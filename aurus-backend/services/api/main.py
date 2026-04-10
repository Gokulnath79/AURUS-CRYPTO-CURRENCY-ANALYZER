import asyncio
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from shared.auth import decode_access_token
from shared.config import get_settings
from shared.redis_client import check_redis, redis_client
from shared.schemas import HealthResponse

settings = get_settings()
security = HTTPBearer(auto_error=False)
app = FastAPI(title="aurus-api", version="2.0.0")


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
    vwap_raw, spread_raw, updated_at = await redis_client.hmget(
        key, "vwap", "exchange_spread", "updated_at"
    )
    if not any([vwap_raw, spread_raw, updated_at]):
        data = await _read_metric(symbol)
        metric_name = data.get("metric_name")
        metric_value = data.get("metric_value")
        updated_at = data.get("updated_at")
        if metric_name == "volume_weighted_price":
            vwap_raw = metric_value
        elif metric_name == "exchange_spread":
            spread_raw = metric_value
    return {
        "vwap": _parse_float(vwap_raw, "vwap", symbol) if vwap_raw is not None else None,
        "exchange_spread": _parse_float(spread_raw, "exchange_spread", symbol)
        if spread_raw is not None
        else None,
        "updated_at": updated_at,
    }


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
) -> dict[str, str]:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Missing bearer token")
    subject = decode_access_token(credentials.credentials)
    if not subject:
        raise HTTPException(status_code=401, detail="Invalid token")
    return {"email": subject}


@app.get("/symbols")
async def supported_symbols() -> dict[str, list[str]]:
    return {"symbols": settings.supported_symbols_list}


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    redis_ok = await check_redis()
    status = "ok" if redis_ok else "degraded"
    return HealthResponse(service="api", status=status)


@app.get("/price")
async def get_price(
    symbol: str = Query(default="BTCUSD", min_length=3, max_length=20),
    _: dict[str, str] = Depends(get_current_user),
) -> dict[str, Any]:
    normalized_symbol = _validate_symbol(symbol)
    try:
        metrics = await _load_latest_metrics(normalized_symbol)
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail="Failed to read Redis for price.") from exc

    if metrics["vwap"] is None:
        raise HTTPException(
            status_code=404,
            detail=f"VWAP not available for symbol {normalized_symbol}.",
        )

    return {
        "symbol": normalized_symbol,
        "price": metrics["vwap"],
        "price_type": "volume_weighted_price",
        "updated_at": metrics["updated_at"] or datetime.now(timezone.utc).isoformat(),
    }


@app.get("/spread")
async def get_spread(
    symbol: str = Query(default="BTCUSD", min_length=3, max_length=20),
    _: dict[str, str] = Depends(get_current_user),
) -> dict[str, Any]:
    normalized_symbol = _validate_symbol(symbol)
    try:
        metrics = await _load_latest_metrics(normalized_symbol)
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail="Failed to read Redis for spread.") from exc

    if metrics["exchange_spread"] is None:
        raise HTTPException(
            status_code=404,
            detail=f"Exchange spread not available for symbol {normalized_symbol}.",
        )

    return {
        "symbol": normalized_symbol,
        "spread": metrics["exchange_spread"],
        "spread_type": "cross_exchange_spread",
        "updated_at": metrics["updated_at"] or datetime.now(timezone.utc).isoformat(),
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
                updated_at = metrics["updated_at"] or datetime.now(timezone.utc).isoformat()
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
