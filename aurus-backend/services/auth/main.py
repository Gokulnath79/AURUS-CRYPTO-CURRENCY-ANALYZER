from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import text

from shared.auth import MAX_BCRYPT_PASSWORD_BYTES, create_access_token, hash_password, verify_password
from shared.database import engine
from shared.schemas import ErrorResponse, SuccessResponse

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


async def init_database() -> None:
    """Initialize database with retry logic and comprehensive error handling."""
    max_retries = 5
    retry_delay = 2
    
    for attempt in range(1, max_retries + 1):
        try:
            logger.info(f"Initializing database (attempt {attempt}/{max_retries})...")
            
            async with engine.begin() as connection:
                # Create users table
                await connection.execute(
                    text(
                        """
                        CREATE TABLE IF NOT EXISTS users (
                            id BIGSERIAL PRIMARY KEY,
                            name TEXT NOT NULL,
                            email TEXT UNIQUE NOT NULL,
                            hashed_password TEXT NOT NULL,
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        )
                        """
                    )
                )
                
                # Create index on email for faster lookups
                await connection.execute(
                    text("CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)")
                )
                
            logger.info("✓ Database initialized successfully. Users table ready.")
            return
            
        except Exception as e:
            logger.warning(
                f"Database initialization failed (attempt {attempt}/{max_retries}): {str(e)}"
            )
            
            if attempt == max_retries:
                logger.error(
                    f"✗ Database initialization failed after {max_retries} attempts. "
                    f"Auth service cannot start without database access."
                )
                raise RuntimeError(
                    f"Failed to initialize database after {max_retries} attempts: {str(e)}"
                ) from e
            
            # Exponential backoff with jitter
            wait_time = retry_delay * attempt
            logger.info(f"Retrying in {wait_time} seconds...")
            await asyncio.sleep(wait_time)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan context manager for startup and shutdown."""
    # Startup
    logger.info("Auth service starting...")
    try:
        await init_database()
        logger.info("✓ Auth service ready for requests")
    except RuntimeError as e:
        logger.error(f"✗ Startup failed: {str(e)}")
        raise
    
    yield
    
    # Shutdown
    logger.info("Auth service shutting down...")
    await engine.dispose()
    logger.info("✓ Auth service shut down complete")


# Create app with lifespan
app = FastAPI(title="aurus-auth", version="1.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=3, max_length=80)
    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)


def success(data: dict) -> JSONResponse:
    payload = SuccessResponse(data=data).model_dump()
    return JSONResponse(status_code=200, content=payload)


def error(code: str, message: str, status_code: int) -> JSONResponse:
    payload = ErrorResponse(code=code, message=message).model_dump()
    return JSONResponse(status_code=status_code, content=payload)


def sanitize_error_message(exc: Exception) -> str:
    message = str(exc)
    lower = message.lower()
    if "password cannot be longer than 72 bytes" in lower:
        return "Password is too long. Please use a shorter password."
    if "truncate manually if necessary" in lower:
        return "Password is too long. Please use a shorter password."
    return "Something went wrong. Please try again."


@app.exception_handler(Exception)
async def global_exception_handler(_, exc: Exception) -> JSONResponse:
    return error("INTERNAL_ERROR", sanitize_error_message(exc), 500)


@app.get("/health")
async def health() -> JSONResponse:
    return success({"service": "auth", "status": "ok"})


@app.get("/health/ready")
async def health_ready() -> JSONResponse:
    """Readiness probe - checks if database is accessible and users table exists."""
    try:
        async with engine.begin() as connection:
            # Check if table exists by querying it
            result = await connection.execute(
                text("SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'users'")
            )
            table_exists = result.scalar()
            
            if not table_exists:
                return JSONResponse(
                    status_code=503,
                    content={"status": "not_ready", "reason": "users table not initialized"}
                )
        
        return success({"service": "auth", "status": "ready"})
    except Exception as e:
        logger.error(f"Readiness check failed: {str(e)}")
        return JSONResponse(
            status_code=503,
            content={"status": "not_ready", "reason": "database unreachable"}
        )


@app.post("/auth/register")
async def register(request: RegisterRequest) -> JSONResponse:
    try:
        email = request.email.strip().lower()
        name = request.name.strip()
        
        logger.info(f"Registration attempt for email: {email}")
        
        if "@" not in email or "." not in email:
            logger.warning(f"Invalid email format: {email}")
            return error("VALIDATION_ERROR", "Please enter a valid email address.", 400)
        
        if len(request.password.encode("utf-8")) > MAX_BCRYPT_PASSWORD_BYTES:
            logger.warning(f"Password too long for email: {email}")
            return error("VALIDATION_ERROR", "Password is too strong. Please use a shorter password.", 400)

        async with engine.begin() as connection:
            # Check if user exists
            existing = await connection.execute(
                text("SELECT id FROM users WHERE email = :email"),
                {"email": email},
            )
            if existing.first():
                logger.warning(f"Registration failed - email already exists: {email}")
                return error("EMAIL_EXISTS", "An account with this email already exists.", 409)

            # Create new user
            try:
                await connection.execute(
                    text(
                        """
                        INSERT INTO users (name, email, hashed_password)
                        VALUES (:name, :email, :hashed_password)
                        """
                    ),
                    {
                        "name": name,
                        "email": email,
                        "hashed_password": hash_password(request.password),
                    },
                )
                logger.info(f"✓ User registered successfully: {email}")
            except Exception as db_error:
                logger.error(f"Database insert error for {email}: {str(db_error)}")
                raise
        
        return success({"message": "User registered successfully"})
    
    except Exception as exc:
        logger.error(f"Registration error: {str(exc)}", exc_info=True)
        return error("INTERNAL_ERROR", sanitize_error_message(exc), 500)


@app.post("/auth/login")
async def login(request: LoginRequest) -> JSONResponse:
    try:
        email = request.email.strip().lower()
        
        logger.info(f"Login attempt for email: {email}")
        
        if "@" not in email or "." not in email:
            logger.warning(f"Invalid email format in login: {email}")
            return error("VALIDATION_ERROR", "Please enter a valid email address.", 400)
        
        if len(request.password.encode("utf-8")) > MAX_BCRYPT_PASSWORD_BYTES:
            logger.warning(f"Password too long in login for email: {email}")
            return error("AUTH_FAILED", "Invalid credentials", 401)

        async with engine.begin() as connection:
            result = await connection.execute(
                text("SELECT id, name, email, hashed_password FROM users WHERE email = :email"),
                {"email": email},
            )
            user = result.mappings().first()

        if not user:
            logger.warning(f"Login failed - user not found: {email}")
            return error("AUTH_FAILED", "Invalid credentials", 401)
        
        if not verify_password(request.password, str(user["hashed_password"])):
            logger.warning(f"Login failed - invalid password for: {email}")
            return error("AUTH_FAILED", "Invalid credentials", 401)

        try:
            token = create_access_token(subject=email)
            logger.info(f"✓ Login successful for: {email}")
            
            return success(
                {
                    "access_token": token,
                    "token_type": "bearer",
                    "user": {
                        "id": int(user["id"]),
                        "name": str(user["name"]),
                        "email": str(user["email"]),
                    },
                }
            )
        except Exception as token_error:
            logger.error(f"Token generation error for {email}: {str(token_error)}")
            raise
    
    except Exception as exc:
        logger.error(f"Login error: {str(exc)}", exc_info=True)
        return error("INTERNAL_ERROR", sanitize_error_message(exc), 500)
