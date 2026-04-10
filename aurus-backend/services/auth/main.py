from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import text

from shared.auth import MAX_BCRYPT_PASSWORD_BYTES, create_access_token, hash_password, verify_password
from shared.database import engine
from shared.schemas import ErrorResponse, SuccessResponse

app = FastAPI(title="aurus-auth", version="1.1.0")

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


@app.exception_handler(Exception)
async def global_exception_handler(_, exc: Exception) -> JSONResponse:
    return error("INTERNAL_ERROR", str(exc), 500)


@app.on_event("startup")
async def startup() -> None:
    async with engine.begin() as connection:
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


@app.get("/health")
async def health() -> JSONResponse:
    return success({"service": "auth", "status": "ok"})


@app.post("/auth/register")
async def register(request: RegisterRequest) -> JSONResponse:
    try:
        email = request.email.strip().lower()
        name = request.name.strip()
        if "@" not in email or "." not in email:
            return error("VALIDATION_ERROR", "Please enter a valid email address.", 400)
        if len(request.password.encode("utf-8")) > MAX_BCRYPT_PASSWORD_BYTES:
            return error("VALIDATION_ERROR", "Password is too long. Please use a shorter password.", 400)

        async with engine.begin() as connection:
            existing = await connection.execute(
                text("SELECT id FROM users WHERE email = :email"),
                {"email": email},
            )
            if existing.first():
                return error("EMAIL_EXISTS", "An account with this email already exists.", 409)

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
        return success({"message": "User registered successfully"})
    except Exception as exc:  # noqa: BLE001
        return error("INTERNAL_ERROR", str(exc), 500)


@app.post("/auth/login")
async def login(request: LoginRequest) -> JSONResponse:
    try:
        email = request.email.strip().lower()
        if "@" not in email or "." not in email:
            return error("VALIDATION_ERROR", "Please enter a valid email address.", 400)
        if len(request.password.encode("utf-8")) > MAX_BCRYPT_PASSWORD_BYTES:
            return error("AUTH_FAILED", "Invalid credentials", 401)

        async with engine.begin() as connection:
            result = await connection.execute(
                text("SELECT id, name, email, hashed_password FROM users WHERE email = :email"),
                {"email": email},
            )
            user = result.mappings().first()

        if not user:
            return error("AUTH_FAILED", "Invalid credentials", 401)
        if not verify_password(request.password, str(user["hashed_password"])):
            return error("AUTH_FAILED", "Invalid credentials", 401)

        token = create_access_token(subject=email)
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
    except Exception as exc:  # noqa: BLE001
        return error("INTERNAL_ERROR", str(exc), 500)
