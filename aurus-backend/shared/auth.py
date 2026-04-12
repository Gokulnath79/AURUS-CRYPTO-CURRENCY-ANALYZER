from datetime import datetime, timedelta, timezone

from jose import JWTError, jwt
from passlib.context import CryptContext

from shared.config import get_settings

settings = get_settings()
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Bcrypt has a hard limit of 72 BYTES for password hashing inclusive of null terminator
# Reference: https://tools.ietf.org/html/crypt#section-5.3
# Maximum user password length string is therefore 71 bytes.
MAX_BCRYPT_PASSWORD_BYTES = 71


def hash_password(password: str) -> str:
    """Hash a password using bcrypt.
    
    Bcrypt has a hard limit of 72 BYTES (inclusive of null byte) for password input.
    This function enforces a limit of 71 string bytes to prevent truncation of longer passwords.
    
    Args:
        password: Plain text password to hash
        
    Returns:
        Hashed password suitable for storage
        
    Raises:
        ValueError: If password exceeds 71 bytes when UTF-8 encoded
    """
    byte_length = len(password.encode("utf-8"))
    if byte_length > MAX_BCRYPT_PASSWORD_BYTES:
        raise ValueError(
            f"Password must be 71 bytes or less (current: {byte_length} bytes)"
        )
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plain password against a bcrypt hash.
    
    Also enforces the 72-byte limit before attempting verification.
    
    Args:
        plain_password: Plain text password to verify
        hashed_password: Bcrypt hash to verify against
        
    Returns:
        True if password matches hash, False otherwise
    """
    byte_length = len(plain_password.encode("utf-8"))
    if byte_length > MAX_BCRYPT_PASSWORD_BYTES:
        return False
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except ValueError:
        return False


def create_access_token(subject: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_access_token_expire_minutes)
    payload = {"sub": subject, "exp": expire}
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> str | None:
    try:
        payload = jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
        return str(payload.get("sub"))
    except JWTError:
        return None
