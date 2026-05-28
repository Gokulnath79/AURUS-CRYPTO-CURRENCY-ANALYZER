import redis.asyncio as redis
import asyncio

from shared.config import get_settings

settings = get_settings()
redis_client = redis.from_url(
    settings.redis_url,
    encoding="utf-8",
    decode_responses=True,
    health_check_interval=30,
    retry_on_timeout=True,
    socket_connect_timeout=settings.redis_socket_connect_timeout_seconds,
    socket_timeout=settings.redis_socket_timeout_seconds,
)


async def check_redis() -> bool:
    try:
        return bool(await redis_client.ping())
    except Exception:
        return False


async def wait_for_redis(max_attempts: int = 12, initial_delay_seconds: float = 0.5) -> None:
    delay_seconds = initial_delay_seconds
    for attempt in range(1, max_attempts + 1):
        if await check_redis():
            return
        if attempt == max_attempts:
            raise RuntimeError("Redis connection failed during startup")
        await asyncio.sleep(delay_seconds)
        delay_seconds = min(delay_seconds * 1.7, 5.0)
