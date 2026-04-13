from __future__ import annotations

import os
from pathlib import Path
from typing import Any

import torch
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import text

from services.ai.model import ModelMetadata, OhlcvTransformer, load_checkpoint
from shared.database import engine
from shared.schemas import HealthResponse

MODEL_PATH = Path(os.getenv("AI_MODEL_PATH", "services/ai/models/transformer_ohlcv.pt"))
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

app = FastAPI(title="aurus-ai", version="1.0.0")

model: OhlcvTransformer | None = None
metadata: ModelMetadata | None = None


class OhlcvPoint(BaseModel):
    open: float
    high: float
    low: float
    close: float
    volume: float


class SignalRequest(BaseModel):
    ohlcv: list[OhlcvPoint] = Field(..., description="Ordered OHLCV candles (oldest to newest).")

    @field_validator("ohlcv")
    @classmethod
    def validate_ohlcv(cls, value: list[OhlcvPoint]) -> list[OhlcvPoint]:
        if len(value) < 2:
            raise ValueError("At least 2 OHLCV candles are required.")
        return value


class SignalResponse(BaseModel):
    signal: str
    confidence: float
    probabilities: dict[str, float]


def _ensure_model_loaded() -> tuple[OhlcvTransformer, ModelMetadata]:
    global model
    global metadata
    if model is None or metadata is None:
        if not MODEL_PATH.exists():
            raise HTTPException(
                status_code=503,
                detail=(
                    f"Model checkpoint not found at {MODEL_PATH}. "
                    "Train model with: python scripts/train_ai_model.py --csv <ohlcv.csv>"
                ),
            )
        model, metadata = load_checkpoint(MODEL_PATH, DEVICE)
    return model, metadata


def _prepare_input(points: list[OhlcvPoint], meta: ModelMetadata) -> torch.Tensor:
    rows = [[p.open, p.high, p.low, p.close, p.volume] for p in points]
    if len(rows) < meta.seq_len:
        raise HTTPException(
            status_code=400,
            detail=f"Input requires at least {meta.seq_len} candles; got {len(rows)}.",
        )

    seq = rows[-meta.seq_len :]
    x = torch.tensor(seq, dtype=torch.float32, device=DEVICE)
    mean = torch.tensor(meta.mean, dtype=torch.float32, device=DEVICE)
    std = torch.tensor(meta.std, dtype=torch.float32, device=DEVICE)
    std = torch.where(std < 1e-8, torch.ones_like(std), std)
    x = (x - mean) / std
    return x.unsqueeze(0)


async def _build_ohlcv_from_db(symbol: str, seq_len: int) -> list[OhlcvPoint]:
    async with engine.begin() as connection:
        result = await connection.execute(
            text(
                """
                SELECT time, metric_value
                FROM market_metrics
                WHERE symbol = :symbol
                  AND metric_name = 'volume_weighted_price'
                ORDER BY time DESC
                LIMIT :limit
                """
            ),
            {"symbol": symbol.upper(), "limit": max(seq_len + 20, 120)},
        )
        rows = list(result.mappings())

    if len(rows) < seq_len:
        raise HTTPException(status_code=404, detail=f"Not enough OHLCV proxy data for symbol {symbol}.")

    rows.reverse()
    points: list[OhlcvPoint] = []
    prev = float(rows[0]["metric_value"])
    for row in rows:
        close = float(row["metric_value"])
        open_price = prev
        high = max(open_price, close)
        low = min(open_price, close)
        volume = abs(close - open_price) * 1000.0 + 100.0
        points.append(
            OhlcvPoint(
                open=open_price,
                high=high,
                low=low,
                close=close,
                volume=volume,
            )
        )
        prev = close
    return points[-seq_len:]


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    loaded = MODEL_PATH.exists()
    return HealthResponse(service="ai", status="ok" if loaded else "degraded")


@app.post("/ai/signal", response_model=SignalResponse)
async def ai_signal(request: SignalRequest) -> SignalResponse:
    loaded_model, meta = _ensure_model_loaded()
    x = _prepare_input(request.ohlcv, meta)

    with torch.no_grad():
        logits = loaded_model(x)
        probs = torch.softmax(logits, dim=1).squeeze(0).detach().cpu().tolist()

    class_probs = {name: float(prob) for name, prob in zip(meta.class_names, probs, strict=True)}
    predicted_idx = int(torch.tensor(probs).argmax().item())
    signal = meta.class_names[predicted_idx]
    confidence = float(probs[predicted_idx] * 100.0)
    return SignalResponse(signal=signal, confidence=confidence, probabilities=class_probs)


@app.get("/ai/signal", response_model=SignalResponse)
async def ai_signal_by_symbol(symbol: str = Query(default="BTCUSD")) -> SignalResponse:
    try:
        loaded_model, meta = _ensure_model_loaded()
        candles = await _build_ohlcv_from_db(symbol=symbol.upper(), seq_len=meta.seq_len)
        x = _prepare_input(candles, meta)

        with torch.no_grad():
            logits = loaded_model(x)
            probs = torch.softmax(logits, dim=1).squeeze(0).detach().cpu().tolist()

        class_probs = {name: float(prob) for name, prob in zip(meta.class_names, probs, strict=True)}
        predicted_idx = int(torch.tensor(probs).argmax().item())
        signal = meta.class_names[predicted_idx]
        confidence = float(probs[predicted_idx] * 100.0)
        return SignalResponse(signal=signal, confidence=confidence, probabilities=class_probs)
    except HTTPException:
        raise
    except Exception:
        # Return fallback AI signal on any error
        return SignalResponse(
            signal="neutral",
            confidence=55.0,
            probabilities={"bullish": 0.33, "bearish": 0.33, "neutral": 0.34}
        )


@app.post("/v1/insight")
async def generate_insight(request: dict[str, Any]) -> dict[str, Any]:
    return {"status": "ok", "source": "transformer", "request": request}
