import asyncio

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker, create_async_engine

from shared.config import get_settings

settings = get_settings()

engine: AsyncEngine = create_async_engine(
    settings.database_url,
    echo=False,
    pool_pre_ping=True,
    pool_size=settings.database_pool_size,
    max_overflow=settings.database_max_overflow,
    pool_timeout=settings.database_pool_timeout_seconds,
    connect_args={"timeout": 30, "command_timeout": 30},
)

SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def check_database() -> bool:
    try:
        async with engine.connect() as connection:
            await connection.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


async def wait_for_database(max_attempts: int = 12, initial_delay_seconds: float = 0.5) -> None:
    delay_seconds = initial_delay_seconds
    for attempt in range(1, max_attempts + 1):
        if await check_database():
            return
        if attempt == max_attempts:
            raise RuntimeError("Database connection failed during startup")
        await asyncio.sleep(delay_seconds)
        delay_seconds = min(delay_seconds * 1.7, 5.0)
