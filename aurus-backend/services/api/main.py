import asyncio
import json
import logging
import os
import time
from datetime import datetime, timezone
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware  # ✅ ADD THIS

from shared.config import get_settings
from shared.redis_client import check_redis, redis_client, wait_for_redis
from shared.schemas import HealthResponse

settings = get_settings()
app = FastAPI(title="aurus-api", version="2.0.0")
logger = logging.getLogger("api")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_allowed_origins_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

COINGECKO_BASE = "https://api.coingecko.com/api/v3"
SUPPORTED_FIAT = {"usd", "inr", "eur", "gbp", "jpy", "aed"}
DAY_ALIASES = {"24H": "1", "7D": "7", "1M": "30", "1Y": "365", "ALL": "max"}
MARKET_THROTTLE_SECONDS = 5.0

API_SYMBOL_TO_COIN_ID = {
    "BTC": "bitcoin",
    "ETH": "ethereum",
    "USDT": "tether",
    "BNB": "binancecoin",
    "SOL": "solana",
    "ADA": "cardano",
    "XRP": "ripple",
    "DOGE": "dogecoin",
    "USDC": "usd-coin",
    "TRX": "tron",
    "SHIB": "shiba-inu",
    "BDX": "beldex",
    "MATIC": "matic-network",
    "DOT": "polkadot",
    "LTC": "litecoin",
    "AVAX": "avalanche-2",
    "LINK": "chainlink",
}

PRICE_CACHE_TTL = 10
MARKET_CACHE_TTL = 60
SPREAD_CACHE_TTL = 10
STALE_CACHE_TTL = 86400
UPSTREAM_REQUEST_TIMEOUT_SECONDS = 10.0
UPSTREAM_RETRY_ATTEMPTS = 2
UPSTREAM_CIRCUIT_BREAKER_FAILURES = 4
UPSTREAM_CIRCUIT_BREAKER_MAX_OPEN_SECONDS = 120.0
UPSTREAM_PRICE_POLL_BASE_SECONDS = 15.0

STATIC_FX_RATES = {
    "usd": 1.0,
    "inr": 83.0,
    "eur": 0.92,
    "gbp": 0.79,
    "jpy": 155.0,
    "aed": 3.67,
}

_price_task: asyncio.Task | None = None
_market_throttle_lock = asyncio.Lock()
_market_last_request_at: dict[str, float] = {}
_price_refresh_lock = asyncio.Lock()
_price_refresh_last_at = 0.0
_upstream_failure_count = 0
_upstream_circuit_open_until = 0.0


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalize_currency(currency: str) -> str:
    normalized = currency.lower()
    if normalized not in SUPPORTED_FIAT:
        raise HTTPException(status_code=400, detail=f"Unsupported currency: {currency}")
    return normalized


def _normalize_days(days: str) -> str:
    normalized = DAY_ALIASES.get(days.upper(), days.lower())
    if normalized not in {"1", "7", "14", "30", "90", "180", "365", "max"}:
        raise HTTPException(status_code=400, detail=f"Unsupported days: {days}")
    return normalized


def _resolve_coin_id(symbol: str) -> str:
    raw = symbol.strip()
    if not raw:
        raise HTTPException(status_code=400, detail="Symbol is required")

    upper = raw.upper()
    if upper.endswith("USD"):
        upper = upper[:-3]

    if upper in API_SYMBOL_TO_COIN_ID:
        return API_SYMBOL_TO_COIN_ID[upper]

    return raw.lower()


async def _cache_get_json(key: str) -> Any | None:
    raw = await redis_client.get(key)
    if not raw:
        return None
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return None


async def _cache_set_json(
    key: str,
    value: Any,
    ttl_seconds: int,
    stale_ttl: int = STALE_CACHE_TTL,
    update_stale: bool = True,
) -> None:
    payload = json.dumps(value)
    await redis_client.setex(key, ttl_seconds, payload)
    if update_stale:
        await redis_client.setex(f"{key}:stale", stale_ttl, payload)


def _is_non_empty_payload(payload: Any) -> bool:
    if payload is None:
        return False
    if isinstance(payload, dict):
        return bool(payload)
    if isinstance(payload, list):
        return len(payload) > 0
    return True


async def _fetch_json(path: str, params: dict[str, Any]) -> Any:
    global _upstream_failure_count
    global _upstream_circuit_open_until

    now = time.monotonic()
    if now < _upstream_circuit_open_until:
        return None

    backoff_seconds = 0.35
    last_error_status: int | None = None

    for attempt in range(UPSTREAM_RETRY_ATTEMPTS + 1):
        try:
            async with httpx.AsyncClient(timeout=UPSTREAM_REQUEST_TIMEOUT_SECONDS) as client:
                response = await client.get(f"{COINGECKO_BASE}{path}", params=params)

            if response.status_code == 429:
                last_error_status = 429
            elif response.status_code >= 400:
                last_error_status = response.status_code
            else:
                payload = response.json()
                if _is_non_empty_payload(payload):
                    _upstream_failure_count = 0
                    _upstream_circuit_open_until = 0.0
                    return payload

            if attempt < UPSTREAM_RETRY_ATTEMPTS:
                await asyncio.sleep(backoff_seconds)
                backoff_seconds = min(backoff_seconds * 2.0, 2.5)
                continue
        except Exception:  # noqa: BLE001
            if attempt < UPSTREAM_RETRY_ATTEMPTS:
                await asyncio.sleep(backoff_seconds)
                backoff_seconds = min(backoff_seconds * 2.0, 2.5)
                continue

    _upstream_failure_count += 1
    if _upstream_failure_count >= UPSTREAM_CIRCUIT_BREAKER_FAILURES:
        open_seconds = min(
            UPSTREAM_CIRCUIT_BREAKER_MAX_OPEN_SECONDS,
            float(2 ** (_upstream_failure_count - UPSTREAM_CIRCUIT_BREAKER_FAILURES + 1)) * 5.0,
        )
        _upstream_circuit_open_until = time.monotonic() + open_seconds
        if last_error_status == 429:
            logger.warning("upstream circuit breaker opened for %.1fs after repeated 429 responses", open_seconds)
        else:
            logger.warning("upstream circuit breaker opened for %.1fs after repeated failures", open_seconds)

    return None


async def _cached_external_json(
    cache_key: str,
    ttl_seconds: int,
    path: str,
    params: dict[str, Any],
    fallback: Any | None = None,
) -> Any:
    cached = await _cache_get_json(cache_key)
    if cached is not None:
        return cached

    lock_key = f"{cache_key}:lock"
    have_lock = bool(await redis_client.set(lock_key, "1", ex=ttl_seconds, nx=True))
    if not have_lock:
        for _ in range(10):
            await asyncio.sleep(0.2)
            waited = await _cache_get_json(cache_key)
            if waited is not None:
                return waited

    try:
        fresh = await _fetch_json(path, params)
        if _is_non_empty_payload(fresh):
            await _cache_set_json(cache_key, fresh, ttl_seconds)
            return fresh

        stale = await _cache_get_json(f"{cache_key}:stale")
        if stale is not None:
            await _cache_set_json(cache_key, stale, ttl_seconds)
            return stale

        return fallback
    finally:
        if have_lock:
            await redis_client.delete(lock_key)


async def _refresh_prices_once() -> bool:
    coin_ids = list(API_SYMBOL_TO_COIN_ID.values())
    if not coin_ids:
        return False

    ids_param = ",".join(coin_ids)
    vs_currencies = ",".join(sorted(SUPPORTED_FIAT))
    payload = await _fetch_json(
        "/simple/price",
        {
            "ids": ids_param,
            "vs_currencies": vs_currencies,
            "include_last_updated_at": "true",
        },
    )
    if not isinstance(payload, dict):
        return False

    now = _now_iso()
    updates = 0
    for coin_id in coin_ids:
        row = payload.get(coin_id) if isinstance(payload, dict) else None
        if not isinstance(row, dict):
            continue
        updated = row.get("last_updated_at")
        usd_price = row.get("usd")
        if not isinstance(usd_price, (int, float)):
            continue

        base_item = {
            "symbol": coin_id,
            "price_usd": float(usd_price),
            "updated_at": datetime.fromtimestamp(updated, tz=timezone.utc).isoformat()
            if isinstance(updated, (int, float))
            else now,
            "source": "coingecko",
        }
        await _cache_set_json(f"price:{coin_id}:usd:base", base_item, PRICE_CACHE_TTL)
        updates += 1

        for fiat in SUPPORTED_FIAT:
            direct = row.get(fiat)
            if not isinstance(direct, (int, float)):
                continue
            item = {
                "symbol": coin_id,
                "currency": fiat,
                "price": float(direct),
                "updated_at": base_item["updated_at"],
                "source": "coingecko",
            }
            await _cache_set_json(f"price:{coin_id}:{fiat}", item, PRICE_CACHE_TTL)
            updates += 1

    return updates > 0


async def _price_updater_loop() -> None:
    delay_seconds = UPSTREAM_PRICE_POLL_BASE_SECONDS
    while True:
        try:
            refreshed = await _refresh_prices_once()
            if refreshed:
                delay_seconds = UPSTREAM_PRICE_POLL_BASE_SECONDS
            else:
                delay_seconds = min(delay_seconds * 1.8, UPSTREAM_CIRCUIT_BREAKER_MAX_OPEN_SECONDS)
        except Exception:  # noqa: BLE001
            delay_seconds = min(delay_seconds * 1.8, UPSTREAM_CIRCUIT_BREAKER_MAX_OPEN_SECONDS)
        await asyncio.sleep(delay_seconds)


async def _throttled_batch_price_refresh(min_interval_seconds: float = 5.0) -> bool:
    global _price_refresh_last_at

    now = time.monotonic()
    if now - _price_refresh_last_at < min_interval_seconds:
        return False

    async with _price_refresh_lock:
        now = time.monotonic()
        if now - _price_refresh_last_at < min_interval_seconds:
            return False
        refreshed = await _refresh_prices_once()
        _price_refresh_last_at = time.monotonic()
        return refreshed


async def _read_metric(symbol: str) -> dict[str, str]:
    key = f"processor:latest:{symbol}"
    data = await redis_client.hgetall(key)
    if not data:
        raise HTTPException(
            status_code=404,
            detail=f"No metrics available in Redis for symbol {symbol}.",
        )
    return data


def _parse_float(value: str | None, metric_name: str, symbol: str) -> float:
    if value is None:
        raise HTTPException(
            status_code=404,
            detail=f"{metric_name} is not available for symbol {symbol}.",
        )
    try:
        return float(value)
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Invalid {metric_name} value in Redis for symbol {symbol}.",
        ) from exc


def _validate_symbol(symbol: str) -> str:
    normalized = symbol.upper()
    if normalized not in settings.supported_symbols_list:
        raise HTTPException(status_code=400, detail=f"Unsupported symbol: {normalized}")
    return normalized


async def _load_latest_metrics(symbol: str) -> dict[str, Any]:
    key = f"processor:latest:{symbol}"
    vwap_raw, spread_raw, updated_at = await redis_client.hmget(key, "vwap", "exchange_spread", "updated_at")

    if not any([vwap_raw, spread_raw, updated_at]):
        raise HTTPException(
            status_code=404,
            detail=f"No live metrics available for symbol {symbol}.",
        )

    return {
        "vwap": _parse_float(vwap_raw, "vwap", symbol) if vwap_raw is not None else None,
        "exchange_spread": _parse_float(spread_raw, "exchange_spread", symbol) if spread_raw is not None else None,
        "updated_at": updated_at,
    }


def _market_raw_fallback(price_hint: float | None = None) -> dict[str, Any]:
    safe_price = float(price_hint) if isinstance(price_hint, (int, float)) and price_hint > 0 else None
    if safe_price is None:
        return {
            "prices": [],
            "volumes": [],
            "market_caps": [],
        }
    return {
        "prices": [[int(time.time() * 1000), safe_price]],
        "volumes": [],
        "market_caps": [],
    }


def _market_payload_fallback(symbol: str, currency: str, days: str, price_hint: float | None = None) -> dict[str, Any]:
    raw = _market_raw_fallback(price_hint)
    prices_rows = raw.get("prices") if isinstance(raw, dict) else []
    px = None
    ts_ms = int(time.time() * 1000)
    if isinstance(prices_rows, list) and prices_rows:
        row = prices_rows[0]
        if isinstance(row, list) and len(row) >= 2:
            if isinstance(row[0], (int, float)):
                ts_ms = int(row[0])
            if isinstance(row[1], (int, float)):
                px = float(row[1])
    return {
        "symbol": symbol,
        "currency": currency,
        "days": days,
        "price": px,
        "updated_at": _now_iso(),
        "market_cap": None,
        "volume_24h": None,
        "high_24h": float(px) if isinstance(px, (int, float)) else None,
        "low_24h": float(px) if isinstance(px, (int, float)) else None,
        "prices": (
            [
                {
                    "timestamp": int(ts_ms),
                    "time": int(ts_ms // 1000),
                    "price": float(px),
                }
            ]
            if isinstance(px, (int, float))
            else []
        ),
    }


def _market_points_count(payload: Any) -> int:
    if not isinstance(payload, dict):
        return 0
    prices = payload.get("prices")
    if not isinstance(prices, list):
        return 0
    return len(prices)


def _is_valid_market_payload(payload: Any) -> bool:
    if not isinstance(payload, dict):
        return False
    if _market_points_count(payload) < 2:
        return False
    prices = payload.get("prices")
    if not isinstance(prices, list):
        return False
    first = prices[0] if prices else None
    last = prices[-1] if prices else None
    return (
        isinstance(first, dict)
        and isinstance(last, dict)
        and isinstance(first.get("time"), int)
        and isinstance(last.get("time"), int)
        and isinstance(first.get("price"), (int, float))
        and isinstance(last.get("price"), (int, float))
    )


def _derive_spread_from_market_payload(payload: Any) -> float | None:
    if not isinstance(payload, dict):
        return None

    high = payload.get("high_24h")
    low = payload.get("low_24h")
    if isinstance(high, (int, float)) and isinstance(low, (int, float)) and float(high) >= float(low):
        return float(high) - float(low)

    prices = payload.get("prices")
    if not isinstance(prices, list) or not prices:
        return None
    values: list[float] = []
    for row in prices:
        if isinstance(row, dict):
            val = row.get("price")
            if isinstance(val, (int, float)):
                values.append(float(val))
        elif isinstance(row, list) and len(row) >= 2 and isinstance(row[1], (int, float)):
            values.append(float(row[1]))
    if len(values) < 2:
        return None
    return max(values) - min(values)


async def _fallback_spread_from_market(symbol: str) -> float | None:
    try:
        coin_id = _resolve_coin_id(symbol)
    except HTTPException:
        return None

    market_key = f"market:{coin_id}:usd:1"
    for key in (market_key, f"{market_key}:stale"):
        payload = await _cache_get_json(key)
        spread = _derive_spread_from_market_payload(payload)
        if isinstance(spread, (int, float)):
            return float(spread)
    return None


def _fx_rate_from_prices(fiat_price: float | None, usd_price: float | None, fiat: str) -> float | None:
    if fiat == "usd":
        return 1.0
    if isinstance(fiat_price, (int, float)) and isinstance(usd_price, (int, float)) and float(usd_price) > 0:
        ratio = float(fiat_price) / float(usd_price)
        if ratio > 0:
            return ratio
    static_rate = STATIC_FX_RATES.get(fiat)
    return float(static_rate) if isinstance(static_rate, (int, float)) and static_rate > 0 else None


def _convert_market_payload_currency(base_payload: dict[str, Any], currency: str, fx_rate: float) -> dict[str, Any]:
    converted = dict(base_payload)
    converted["currency"] = currency
    converted["source"] = f"usd_cache_converted:{currency}"
    for field in ("price", "market_cap", "volume_24h", "high_24h", "low_24h"):
        value = converted.get(field)
        if isinstance(value, (int, float)):
            converted[field] = float(value) * fx_rate
    prices = converted.get("prices")
    if isinstance(prices, list):
        new_prices: list[dict[str, Any]] = []
        for item in prices:
            if isinstance(item, dict):
                next_item = dict(item)
                price_value = next_item.get("price")
                if isinstance(price_value, (int, float)):
                    next_item["price"] = float(price_value) * fx_rate
                new_prices.append(next_item)
        converted["prices"] = new_prices
    return converted


async def _allow_market_upstream(request_key: str) -> bool:
    now = time.monotonic()
    async with _market_throttle_lock:
        if len(_market_last_request_at) > 1024:
            cutoff = now - (MARKET_THROTTLE_SECONDS * 4)
            stale_keys = [k for k, ts in _market_last_request_at.items() if ts < cutoff]
            for key in stale_keys:
                _market_last_request_at.pop(key, None)
        previous = _market_last_request_at.get(request_key)
        if previous is not None and (now - previous) < MARKET_THROTTLE_SECONDS:
            return False
        _market_last_request_at[request_key] = now
        return True


async def _latest_cached_price(coin_id: str, fiat: str) -> float | None:
    for key in (f"price:{coin_id}:{fiat}", f"price:{coin_id}:{fiat}:stale"):
        row = await _cache_get_json(key)
        if isinstance(row, dict):
            price = row.get("price")
            if isinstance(price, (int, float)):
                return float(price)
    if fiat == "usd":
        for key in (f"price:{coin_id}:usd:base", f"price:{coin_id}:usd:base:stale"):
            row = await _cache_get_json(key)
            if isinstance(row, dict):
                price = row.get("price_usd")
                if isinstance(price, (int, float)):
                    return float(price)
    return None


async def _resolve_fx_rate(coin_id: str, fiat: str) -> tuple[float | None, str]:
    if fiat == "usd":
        return 1.0, "identity"

    fx_key = f"fx:usd:{fiat}"
    cached = await _cache_get_json(fx_key)
    if isinstance(cached, dict):
        rate = cached.get("rate")
        if isinstance(rate, (int, float)) and float(rate) > 0:
            return float(rate), str(cached.get("source") or "cache")

    direct = await _fetch_json(
        "/simple/price",
        {"ids": coin_id, "vs_currencies": f"usd,{fiat}"},
    )
    if isinstance(direct, dict):
        row = direct.get(coin_id)
        if isinstance(row, dict):
            ratio = _fx_rate_from_prices(row.get(fiat), row.get("usd"), fiat)
            if isinstance(ratio, (int, float)) and ratio > 0:
                payload = {"rate": float(ratio), "source": "coingecko", "updated_at": _now_iso()}
                await _cache_set_json(fx_key, payload, 300)
                return float(ratio), "coingecko"

    stale = await _cache_get_json(f"{fx_key}:stale")
    if isinstance(stale, dict):
        rate = stale.get("rate")
        if isinstance(rate, (int, float)) and float(rate) > 0:
            return float(rate), "stale_fx"

    static_rate = STATIC_FX_RATES.get(fiat)
    if isinstance(static_rate, (int, float)) and static_rate > 0:
        return float(static_rate), "static_fx"

    return None, "unavailable"


@app.on_event("startup")
async def startup_event() -> None:
    global _price_task
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")
    logger.info("api startup: checking redis connectivity")
    await wait_for_redis()
    logger.info("api startup: redis connected, refreshing warm price cache")
    await _refresh_prices_once()
    _price_task = asyncio.create_task(_price_updater_loop())
    logger.info("api startup complete")


@app.on_event("shutdown")
async def shutdown_event() -> None:
    for task in (_price_task,):
        if task:
            task.cancel()
    await asyncio.gather(*[t for t in (_price_task,) if t], return_exceptions=True)


@app.get("/symbols")
async def supported_symbols() -> dict[str, list[str]]:
    return {"symbols": settings.supported_symbols_list}


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    redis_ok = await check_redis()
    status = "ok" if redis_ok else "degraded"
    return HealthResponse(service="api", status=status)


@app.get("/ready")
async def ready() -> dict[str, Any]:
    redis_ok = await check_redis()
    if not redis_ok:
        raise HTTPException(status_code=503, detail="Redis unavailable")
    return {
        "service": "api",
        "status": "ready",
    }


@app.get("/api/price")
async def api_price(
    symbol: str = Query(default="bitcoin", min_length=2, max_length=40),
    currency: str = Query(default="usd", min_length=3, max_length=5),
) -> dict[str, Any]:
    coin_id = _resolve_coin_id(symbol)
    fiat = _normalize_currency(currency)
    cache_key = f"price:{coin_id}:{fiat}"

    cached = await _cache_get_json(cache_key)
    if isinstance(cached, dict):
        return cached

    refreshed = await _throttled_batch_price_refresh()
    if refreshed:
        warmed = await _cache_get_json(cache_key)
        if isinstance(warmed, dict):
            return warmed

    direct = await _cached_external_json(
        cache_key=f"price:direct:{coin_id}:{fiat}",
        ttl_seconds=PRICE_CACHE_TTL,
        path="/simple/price",
        params={
            "ids": coin_id,
            "vs_currencies": f"{fiat},usd" if fiat != "usd" else "usd",
            "include_last_updated_at": "true",
        },
        fallback=None,
    )
    if isinstance(direct, dict):
        coin_row = direct.get(coin_id)
        if isinstance(coin_row, dict):
            direct_price = coin_row.get(fiat)
            if isinstance(direct_price, (int, float)):
                ts = coin_row.get("last_updated_at")
                updated = (
                    datetime.fromtimestamp(float(ts), tz=timezone.utc).isoformat()
                    if isinstance(ts, (int, float))
                    else _now_iso()
                )
                payload = {
                    "symbol": coin_id,
                    "price": float(direct_price),
                    "currency": fiat,
                    "source": "coingecko_direct",
                    "updated_at": updated,
                }
                await _cache_set_json(cache_key, payload, PRICE_CACHE_TTL)
                return payload

    stale = await _cache_get_json(f"{cache_key}:stale")
    if isinstance(stale, dict):
        stale_payload = dict(stale)
        stale_payload["source"] = f"{stale_payload.get('source', 'cache')}:stale"
        return stale_payload

    usd_price = await _latest_cached_price(coin_id, "usd")
    if isinstance(usd_price, (int, float)) and usd_price > 0:
        fx_rate, fx_source = await _resolve_fx_rate(coin_id, fiat)
        if isinstance(fx_rate, (int, float)) and fx_rate > 0:
            payload = {
                "symbol": coin_id,
                "price": float(usd_price) * float(fx_rate),
                "currency": fiat,
                "source": f"usd_converted:{fx_source}",
                "updated_at": _now_iso(),
            }
            await _cache_set_json(cache_key, payload, PRICE_CACHE_TTL, update_stale=fx_source != "static_fx")
            return payload

    raise HTTPException(status_code=503, detail=f"Price unavailable for {coin_id} in {fiat}")


@app.get("/api/market")
async def get_market(
    symbol: str = Query(default="bitcoin", min_length=2, max_length=40),
    currency: str = Query(default="usd", min_length=3, max_length=5),
    days: str = Query(default="1", min_length=1, max_length=10),
) -> dict[str, Any]:
    coin_id = _resolve_coin_id(symbol)
    fiat = _normalize_currency(currency)
    normalized_days = _normalize_days(days)
    market_request_key = f"{coin_id}:{fiat}:{normalized_days}"

    market_cache_key = f"market:{coin_id}:{fiat}:{normalized_days}"
    cached = await _cache_get_json(market_cache_key)
    if isinstance(cached, dict):
        return cached

    stale_payload = await _cache_get_json(f"{market_cache_key}:stale")
    if not await _allow_market_upstream(market_request_key):
        if _is_valid_market_payload(stale_payload):
            logger.info("market throttle hit; serving stale dataset for %s", market_request_key)
            return stale_payload
        throttled_fallback = _market_payload_fallback(coin_id, fiat, normalized_days, await _latest_cached_price(coin_id, fiat))
        throttled_fallback["source"] = "throttled_degraded"
        throttled_fallback["degraded"] = True
        return throttled_fallback

    snapshot = await _cached_external_json(
        cache_key=f"market:snapshot:{coin_id}:{fiat}",
        ttl_seconds=MARKET_CACHE_TTL,
        path="/coins/markets",
        params={"vs_currency": fiat, "ids": coin_id},
        fallback=None,
    )
    market_rows = await _cached_external_json(
        cache_key=f"market:prices:{coin_id}:{fiat}:{normalized_days}",
        ttl_seconds=MARKET_CACHE_TTL,
        path=f"/coins/{coin_id}/market_chart",
        params={"vs_currency": fiat, "days": normalized_days},
        fallback=None,
    )

    snapshot_row = snapshot[0] if isinstance(snapshot, list) and snapshot else {}
    prices: list[dict[str, Any]] = []
    market_caps_series: list[list[Any]] = []
    volumes_series: list[list[Any]] = []
    if isinstance(market_rows, dict):
        series = market_rows.get("prices")
        if isinstance(series, list):
            for row in series:
                if isinstance(row, list) and len(row) >= 2:
                    ts_raw, price_raw = row[0], row[1]
                    if isinstance(ts_raw, (int, float)) and isinstance(price_raw, (int, float)):
                        prices.append(
                            {
                                "timestamp": int(ts_raw),
                                "time": int(ts_raw // 1000),
                                "price": float(price_raw),
                            }
                        )
        raw_market_caps = market_rows.get("market_caps")
        if isinstance(raw_market_caps, list):
            market_caps_series = raw_market_caps
        raw_volumes = market_rows.get("total_volumes")
        if isinstance(raw_volumes, list):
            volumes_series = raw_volumes

    if len(prices) < 2 and fiat != "usd":
        usd_cache_key = f"market:{coin_id}:usd:{normalized_days}"
        usd_payload = await _cache_get_json(usd_cache_key)
        if not _is_valid_market_payload(usd_payload):
            usd_payload = await _cache_get_json(f"{usd_cache_key}:stale")
        if _is_valid_market_payload(usd_payload):
            fx_rate, fx_source = await _resolve_fx_rate(coin_id, fiat)
            if isinstance(fx_rate, (int, float)) and fx_rate > 0 and isinstance(usd_payload, dict):
                converted = _convert_market_payload_currency(usd_payload, fiat, float(fx_rate))
                converted["symbol"] = coin_id
                converted["days"] = normalized_days
                converted["updated_at"] = _now_iso()
                converted["source"] = f"usd_market_converted:{fx_source}"
                await _cache_set_json(market_cache_key, converted, min(20, MARKET_CACHE_TTL), update_stale=False)
                return converted

    if len(prices) < 2:
        if _is_valid_market_payload(stale_payload):
            logger.warning("market upstream unavailable; serving stale dataset for %s", market_request_key)
            return stale_payload
        fallback_payload = _market_payload_fallback(
            coin_id,
            fiat,
            normalized_days,
            await _latest_cached_price(coin_id, fiat),
        )
        fallback_payload["source"] = "degraded_fallback"
        fallback_payload["degraded"] = True
        return fallback_payload

    last_market_cap = None
    if market_caps_series:
        last_row = market_caps_series[-1]
        if isinstance(last_row, list) and len(last_row) >= 2 and isinstance(last_row[1], (int, float)):
            last_market_cap = float(last_row[1])

    last_volume = None
    if volumes_series:
        last_row = volumes_series[-1]
        if isinstance(last_row, list) and len(last_row) >= 2 and isinstance(last_row[1], (int, float)):
            last_volume = float(last_row[1])

    high_24h = snapshot_row.get("high_24h")
    low_24h = snapshot_row.get("low_24h")
    if not isinstance(high_24h, (int, float)):
        high_24h = max(p["price"] for p in prices)
    if not isinstance(low_24h, (int, float)):
        low_24h = min(p["price"] for p in prices)

    payload = {
        "symbol": coin_id,
        "currency": fiat,
        "days": normalized_days,
        "price": prices[-1]["price"],
        "updated_at": _now_iso(),
        "market_cap": snapshot_row.get("market_cap") if isinstance(snapshot_row.get("market_cap"), (int, float)) else last_market_cap,
        "volume_24h": snapshot_row.get("total_volume") if isinstance(snapshot_row.get("total_volume"), (int, float)) else last_volume,
        "high_24h": float(high_24h) if isinstance(high_24h, (int, float)) else None,
        "low_24h": float(low_24h) if isinstance(low_24h, (int, float)) else None,
        "prices": prices,
        "source": "coingecko",
    }

    await _cache_set_json(market_cache_key, payload, MARKET_CACHE_TTL)
    return payload


@app.get("/api/spread")
async def api_spread(
    symbol: str = Query(default="BTCUSD", min_length=3, max_length=20),
) -> dict[str, Any]:
    normalized_symbol = symbol.upper()
    cache_key = f"spread:{normalized_symbol}"
    cached = await _cache_get_json(cache_key)
    if isinstance(cached, dict):
        return cached

    try:
        validated = _validate_symbol(normalized_symbol)
        metrics = await _load_latest_metrics(validated)
        spread = metrics.get("exchange_spread")
        payload = {
            "symbol": validated,
            "spread": float(spread) if isinstance(spread, (int, float)) else 0.0,
            "spread_type": "cross_exchange_spread",
            "updated_at": metrics.get("updated_at") or _now_iso(),
            "source": "processor",
        }
    except Exception:
        derived_spread = await _fallback_spread_from_market(normalized_symbol)
        payload = {
            "symbol": normalized_symbol,
            "spread": float(derived_spread) if isinstance(derived_spread, (int, float)) else 0.0,
            "spread_type": "cross_exchange_spread",
            "updated_at": _now_iso(),
            "source": "market_range_fallback" if isinstance(derived_spread, (int, float)) else "fallback",
        }

    await _cache_set_json(cache_key, payload, SPREAD_CACHE_TTL)
    return payload


@app.get("/price")
async def get_price(
    symbol: str = Query(default="BTCUSD", min_length=3, max_length=20),
) -> dict[str, Any]:
    normalized_symbol = _validate_symbol(symbol)
    try:
        metrics = await _load_latest_metrics(normalized_symbol)
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail="Failed to read Redis for price.") from exc

    price = metrics["vwap"]
    if price is None:
        raise HTTPException(
            status_code=404,
            detail=f"vwap is unavailable for symbol {normalized_symbol}.",
        )

    return {
        "symbol": normalized_symbol,
        "price": price,
        "price_type": "volume_weighted_price",
        "updated_at": metrics["updated_at"] or _now_iso(),
    }


@app.get("/spread")
async def get_spread(
    symbol: str = Query(default="BTCUSD", min_length=3, max_length=20),
) -> dict[str, Any]:
    normalized_symbol = _validate_symbol(symbol)
    try:
        metrics = await _load_latest_metrics(normalized_symbol)
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail="Failed to read Redis for spread.") from exc

    spread = metrics["exchange_spread"]
    if spread is None:
        raise HTTPException(
            status_code=404,
            detail=f"exchange_spread is unavailable for symbol {normalized_symbol}.",
        )

    return {
        "symbol": normalized_symbol,
        "spread": spread,
        "spread_type": "cross_exchange_spread",
        "updated_at": metrics["updated_at"] or _now_iso(),
    }


@app.websocket("/ws/live-price")
async def ws_live_price(websocket: WebSocket) -> None:
    await websocket.accept()
    symbol = _validate_symbol(websocket.query_params.get("symbol", "BTCUSD"))
    key = f"processor:latest:{symbol}"
    last_sent_updated_at: str | None = None
    try:
        while True:
            try:
                metrics = await _load_latest_metrics(symbol)
            except HTTPException:
                await asyncio.sleep(1.0)
                continue
            except Exception:
                await websocket.send_json({"error": "redis_unavailable", "symbol": symbol})
                await asyncio.sleep(2.0)
                continue

            if metrics["vwap"] is not None:
                updated_at = metrics["updated_at"] or _now_iso()
                if updated_at != last_sent_updated_at:
                    await websocket.send_json(
                        {
                            "symbol": symbol,
                            "price": metrics["vwap"],
                            "price_type": "volume_weighted_price",
                            "updated_at": updated_at,
                            "redis_key": key,
                        }
                    )
                    last_sent_updated_at = updated_at
            await asyncio.sleep(1.0)
    except WebSocketDisconnect:
        return
    except Exception:
        await websocket.close(code=1011)

SENTIMENT_SERVICE_URL = os.getenv("SENTIMENT_SERVICE_URL", "http://sentiment:8003")
SENTIMENT_CACHE_TTL = 30


@app.get("/api/sentiment")
async def api_sentiment(
    symbol: str = Query(default="BTCUSD", min_length=2, max_length=20),
) -> dict[str, Any]:
    normalized_symbol = symbol.upper()
    cache_key = f"sentiment:{normalized_symbol}"
    cached = await _cache_get_json(cache_key)
    if isinstance(cached, dict):
        return cached

    lock_key = f"{cache_key}:lock"
    have_lock = bool(await redis_client.set(lock_key, "1", ex=SENTIMENT_CACHE_TTL, nx=True))
    if not have_lock:
        for _ in range(10):
            await asyncio.sleep(0.2)
            waited = await _cache_get_json(cache_key)
            if isinstance(waited, dict):
                return waited

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            response = await client.get(
                f"{SENTIMENT_SERVICE_URL}/sentiment",
                params={"symbol": normalized_symbol},
            )
            if response.status_code == 429:
                await asyncio.sleep(1.0)
                response = await client.get(
                    f"{SENTIMENT_SERVICE_URL}/sentiment",
                    params={"symbol": normalized_symbol},
                )
            response.raise_for_status()
            payload = response.json()
            await _cache_set_json(cache_key, payload, SENTIMENT_CACHE_TTL)
            return payload
    except Exception:
        stale = await _cache_get_json(cache_key)
        if isinstance(stale, dict):
            return stale
        raise HTTPException(status_code=503, detail="Sentiment data unavailable")
    finally:
        if have_lock:
            await redis_client.delete(lock_key)
