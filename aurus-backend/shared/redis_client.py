import redis.asyncio as redis

from shared.config import get_settings

settings = get_settings()
redis_client = redis.from_url(settings.redis_url, encoding="utf-8", decode_responses=True)


async def check_redis() -> bool:
    try:
        return bool(await redis_client.ping())
    except Exception:
        return False
