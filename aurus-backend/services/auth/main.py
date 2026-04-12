from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator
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
    """Register request with byte-based password validation.
    
    Bcrypt has a hard limit of 72 BYTES (not characters) for password hashing.
    This is enforced at the Pydantic level to catch validation errors early.
    Reference: https://tools.ietf.org/html/crypt#section-5.3
    """
    name: str = Field(..., min_length=3, max_length=80)
    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=8)
    
    @field_validator('password')
    @classmethod
    def validate_password_bytes(cls, v: str) -> str:
        """Validate password is between 8-71 bytes when UTF-8 encoded.
        
        Bcrypt limitation: passwords longer than 72 bytes (inclusive of null byte) are rejected.
        """
        byte_length = len(v.encode('utf-8'))
        
        if byte_length > MAX_BCRYPT_PASSWORD_BYTES:
            raise ValueError(
                f"Password must be 71 bytes or less (current: {byte_length} bytes)"
            )
        
        return v


class LoginRequest(BaseModel):
    """Login request with byte-based password validation.
    
    Same password constraints as RegisterRequest.
    """
    email: str = Field(..., min_length=5, max_length=254)
    password: str = Field(..., min_length=8)
    
    @field_validator('password')
    @classmethod
    def validate_password_bytes(cls, v: str) -> str:
        """Validate password is between 8-71 bytes when UTF-8 encoded.
        
        Bcrypt limitation: passwords longer than 72 bytes (inclusive of null byte) are rejected.
        """
        byte_length = len(v.encode('utf-8'))
        
        if byte_length > MAX_BCRYPT_PASSWORD_BYTES:
            raise ValueError(
                f"Password must be 71 bytes or less (current: {byte_length} bytes)"
            )
        
        return v


def success(data: dict) -> JSONResponse:
    payload = SuccessResponse(data=data).model_dump()
    return JSONResponse(status_code=200, content=payload)


def error(code: str, message: str, status_code: int) -> JSONResponse:
    payload = ErrorResponse(code=code, message=message).model_dump()
    return JSONResponse(status_code=status_code, content=payload)


def sanitize_error_message(exc: Exception) -> str:
    """Sanitize error messages with strict password validation error handling.
    
    Only converts messages that explicitly mention both "71" and "byte" or
    the exact bcrypt error message to prevent false positives.
    This ensures only real password length errors are reclassified.
    """
    message = str(exc)
    lower = message.lower()
    
    # STRICT: Only match messages that contain BOTH "71" AND "byte" literally
    if "71" in message and "byte" in lower:
        return "Password must be 71 bytes or less. Please use a shorter password."
    
    # Also match the exact bcrypt error message just in case
    if "password is too long. maximum length is 72 bytes" in lower:
        return "Password must be 71 bytes or less. Please use a shorter password."
    
    # Default fallback - do NOT try to guess about password errors
    return "Something went wrong. Please try again."


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc: RequestValidationError) -> JSONResponse:
    """Handle Pydantic validation errors with structured JSON response.
    
    Converts FastAPI's default validation error format (array of errors)
    into a structured ErrorResponse format for consistency.
    """
    errors = exc.errors()
    
    # Extract the first error for user-friendly message
    if errors:
        first_error = errors[0]
        field = first_error.get("loc", [None])[-1]  # Get field name
        msg = first_error.get("msg", "Validation failed")
        
        # Pass pure Pydantic validation errors through cleanly when they don't involve the custom max capacity validation
        if field == "password":
            user_message = msg
            if "Value error," in msg:
                temp_exc = ValueError(msg)
                user_message = sanitize_error_message(temp_exc)
            
            return JSONResponse(
                status_code=422,
                content={"code": "VALIDATION_ERROR", "message": user_message}
            )
        
        # For other fields, return sanitized generic message
        return JSONResponse(
            status_code=422,
            content={"code": "VALIDATION_ERROR", "message": f"{field}: {msg}"}
        )
    
    return JSONResponse(
        status_code=422,
        content={"code": "VALIDATION_ERROR", "message": "Validation failed"}
    )


@app.exception_handler(Exception)
async def global_exception_handler(_, exc: Exception) -> JSONResponse:
    # We should NOT use sanitize_error_message here as it can rewrite unrelated string overlaps
    return error("INTERNAL_ERROR", "An internal server error occurred", 500)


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
            # Note: Password length already validated by Pydantic field_validator
            # hash_password() will do final check and raise if somehow > 72 bytes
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
        return error("INTERNAL_ERROR", "An internal server error occurred. Please try again later.", 500)


@app.post("/auth/login")
async def login(request: LoginRequest) -> JSONResponse:
    try:
        email = request.email.strip().lower()
        
        logger.info(f"Login attempt for email: {email}")
        
        if "@" not in email or "." not in email:
            logger.warning(f"Invalid email format in login: {email}")
            return error("VALIDATION_ERROR", "Please enter a valid email address.", 400)

        # Note: Password length already validated by Pydantic field_validator
        # verify_password() will silently return False if > 71 bytes (bcrypt limit)
        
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
        return error("INTERNAL_ERROR", "An internal server error occurred. Please try again later.", 500)
