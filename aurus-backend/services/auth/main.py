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
from shared.config import get_settings
from shared.database import engine
from shared.database import wait_for_database
from shared.schemas import ErrorResponse, SuccessResponse

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
settings = get_settings()


async def init_database() -> None:
    """Initialize database with retry logic and comprehensive error handling."""
    max_retries = 5
    retry_delay = 2
    
    for attempt in range(1, max_retries + 1):
        try:
            logger.info(f"Initializing database (attempt {attempt}/{max_retries})...")
            await wait_for_database(max_attempts=3)
            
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
    allow_origins=settings.cors_allowed_origins_list,
    allow_credentials=False,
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
        """Validate password UTF-8 byte length for bcrypt (max 72 bytes)."""
        byte_length = len(v.encode("utf-8"))
        if byte_length > MAX_BCRYPT_PASSWORD_BYTES:
            raise ValueError(
                f"Password must be 72 bytes or less (current: {byte_length} bytes)"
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
        """Validate password UTF-8 byte length for bcrypt (max 72 bytes)."""
        byte_length = len(v.encode("utf-8"))
        if byte_length > MAX_BCRYPT_PASSWORD_BYTES:
            raise ValueError(
                f"Password must be 72 bytes or less (current: {byte_length} bytes)"
            )
        return v


def success(data: dict) -> JSONResponse:
    payload = SuccessResponse(data=data).model_dump()
    return JSONResponse(status_code=200, content=payload)


def error(code: str, message: str, status_code: int) -> JSONResponse:
    payload = ErrorResponse(code=code, message=message).model_dump()
    return JSONResponse(status_code=status_code, content=payload)


def sanitize_error_message(exc: Exception) -> str:
    """Map only known bcrypt/password length errors to a friendly message.

    Avoid broad patterns (e.g. generic \"exceed\" / \"maximum\") so unrelated DB or
    driver errors are not mislabeled as password length issues.
    """
    lower = str(exc).lower()
    if "password must be 72 bytes or less" in lower:
        return "Password must be 72 bytes or less. Please use a shorter password."
    if "cannot be longer than 72 bytes" in lower and "password" in lower:
        return "Password must be 72 bytes or less. Please use a shorter password."
    if "maximum length is 72 bytes" in lower:
        return "Password must be 72 bytes or less. Please use a shorter password."
    return "Something went wrong. Please try again."


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(_request, exc: RequestValidationError) -> JSONResponse:
    """Return the same ErrorResponse shape as other auth errors (status, code, message)."""
    errors = exc.errors()
    if not errors:
        return error("VALIDATION_ERROR", "Validation failed", 422)

    first = errors[0]
    loc = first.get("loc", ())
    field = loc[-1] if loc else None
    msg = first.get("msg", "Validation failed")

    if field == "password":
        user_message = msg
        if isinstance(msg, str) and msg.startswith("Value error, "):
            inner = msg.removeprefix("Value error, ").strip()
            user_message = sanitize_error_message(ValueError(inner))
            if user_message == "Something went wrong. Please try again.":
                user_message = inner
        return error("VALIDATION_ERROR", user_message, 422)

    field_label = str(field) if field is not None else "field"
    return error("VALIDATION_ERROR", f"{field_label}: {msg}", 422)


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


@app.get("/ready")
async def ready() -> JSONResponse:
    return await health_ready()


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

            # hash_password enforces 72-byte limit (defense-in-depth after Pydantic)
            try:
                hashed_pw = hash_password(request.password)
            except ValueError as hash_err:
                friendly = sanitize_error_message(hash_err)
                if friendly != "Something went wrong. Please try again.":
                    return error("VALIDATION_ERROR", friendly, 400)
                raise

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
                        "hashed_password": hashed_pw,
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

        # Password length validated by Pydantic; verify_password rejects >72 UTF-8 bytes
        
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
