from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field

from services.alerts.core import enqueue_rule_evaluation, read_history, save_rule
from shared.redis_client import check_redis
from shared.schemas import HealthResponse

app = FastAPI(title="aurus-alerts", version="1.0.0")


class AlertCreateRequest(BaseModel):
    name: str = Field(..., min_length=3, max_length=120)
    symbol: str = Field(default="BTCUSD", min_length=3, max_length=20)
    rule_type: Literal["price_above", "price_below", "spread_above", "spread_below"]
    threshold: float = Field(..., gt=0)
    severity: Literal["low", "medium", "high", "critical"] = "medium"
    cooldown_seconds: int = Field(default=60, ge=1, le=3600)
    enabled: bool = True


class AlertCreateResponse(BaseModel):
    id: str
    status: str
    queued: bool
    created_at: str
    rule: dict[str, Any]


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    redis_ok = await check_redis()
    return HealthResponse(service="alerts", status="ok" if redis_ok else "degraded")


@app.get("/ready")
async def ready() -> dict[str, Any]:
    redis_ok = await check_redis()
    if not redis_ok:
        raise HTTPException(status_code=503, detail="Redis unavailable")
    return {"service": "alerts", "status": "ready"}


@app.post("/alerts", response_model=AlertCreateResponse)
async def create_alert(request: AlertCreateRequest) -> AlertCreateResponse:
    created_at = datetime.now(timezone.utc).isoformat()
    rule_id = str(uuid4())
    rule = {
        "id": rule_id,
        "name": request.name,
        "symbol": request.symbol.upper(),
        "rule_type": request.rule_type,
        "threshold": request.threshold,
        "severity": request.severity,
        "cooldown_seconds": request.cooldown_seconds,
        "enabled": request.enabled,
        "created_at": created_at,
    }
    try:
        await save_rule(rule)
        await enqueue_rule_evaluation(rule_id)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail=f"Failed to persist alert rule: {exc}") from exc

    return AlertCreateResponse(
        id=rule_id,
        status="created",
        queued=True,
        created_at=created_at,
        rule=rule,
    )


@app.get("/alerts/history")
async def alerts_history(limit: int = Query(default=100, ge=1, le=1000)) -> dict[str, Any]:
    try:
        items = await read_history(limit)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=503, detail=f"Failed to fetch alert history: {exc}") from exc
    return {"count": len(items), "items": items}
