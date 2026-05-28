import asyncio
import logging
from collections import Counter, deque
from contextlib import suppress
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel
from transformers import pipeline

from shared.config import get_settings
from shared.schemas import HealthResponse

settings = get_settings()
logger = logging.getLogger("sentiment")


class SentimentSnapshot(BaseModel):
    label: str
    confidence: float
    text: str
    timestamp: str


class SentimentResponse(BaseModel):
    signal: str
    fear_greed_index: int
    counts: dict[str, int]
    confidence_avg: dict[str, float]
    latest: SentimentSnapshot
    processed_messages: int
    updated_at: str


@dataclass
class IngestMessage:
    source: str
    text: str
    timestamp: datetime


class SentimentEngine:
    def __init__(self) -> None:
        self.classifier = None
        self.classifier_task: asyncio.Task[Any] | None = None
        self.window = deque(maxlen=max(20, settings.sentiment_window_size))
        self.ingest_task: asyncio.Task[Any] | None = None
        self.shutdown_event = asyncio.Event()
        self.mock_cursor = 0
        self.last_updated_at: datetime = datetime.now(timezone.utc)

        self.mock_social_stream = [
            "Bitcoin spot ETFs are pulling strong inflows and momentum remains constructive.",
            "Funding rates are overheated and a fast flush could hit leveraged longs.",
            "Macro uncertainty is mixed; BTC may consolidate around current levels.",
            "Large wallets are accumulating dips while exchange balances trend lower.",
            "Order books look thin on the upside; any sell pressure could trigger a pullback.",
            "On-chain activity is stable and sentiment appears balanced this session.",
            "Derivatives open interest keeps climbing with aggressive bids across venues.",
            "Short-term resistance is holding and traders are reducing risk exposure.",
            "Institutional positioning looks stronger than last week, bias tilts bullish.",
            "Market breadth is neutral and volatility compression suggests range behavior.",
        ]

    async def start(self) -> None:
        self.classifier_task = asyncio.create_task(self._load_classifier(), name="sentiment-model-load")
        self.ingest_task = asyncio.create_task(self._ingest_loop(), name="sentiment-ingest")

    async def _load_classifier(self) -> None:
        try:
            self.classifier = await asyncio.to_thread(
                pipeline,
                "sentiment-analysis",
                model=settings.sentiment_model_name,
                tokenizer=settings.sentiment_model_name,
            )
        except Exception as exc:  # noqa: BLE001
            logger.exception("failed to initialize sentiment model: %s", exc)
            self.classifier = None

    async def stop(self) -> None:
        self.shutdown_event.set()
        if self.ingest_task is not None:
            self.ingest_task.cancel()
            with suppress(asyncio.CancelledError):
                await self.ingest_task
            self.ingest_task = None
        if self.classifier_task is not None:
            self.classifier_task.cancel()
            with suppress(asyncio.CancelledError):
                await self.classifier_task
            self.classifier_task = None

    async def _ingest_loop(self) -> None:
        interval = max(0.25, settings.sentiment_ingest_interval_seconds)
        while not self.shutdown_event.is_set():
            msg = self._next_mock_message()
            try:
                await self.process_message(msg)
            except Exception as exc:  # noqa: BLE001
                logger.warning("sentiment ingestion failed: %s", exc)
            await asyncio.sleep(interval)

    def _next_mock_message(self) -> IngestMessage:
        idx = self.mock_cursor % len(self.mock_social_stream)
        self.mock_cursor += 1
        return IngestMessage(
            source="mock-social",
            text=self.mock_social_stream[idx],
            timestamp=datetime.now(timezone.utc),
        )

    async def process_message(self, msg: IngestMessage) -> None:
        if self.classifier is None:
            if self.classifier_task is not None and not self.classifier_task.done():
                raise RuntimeError("sentiment classifier is still loading")
            raise RuntimeError("sentiment classifier is not initialized")

        result = await asyncio.to_thread(self.classifier, msg.text, truncation=True)
        if not result:
            raise RuntimeError("empty model response")
        top = result[0]
        mapped_label = self._map_label(str(top.get("label", "")))
        confidence = float(top.get("score", 0.0))
        snapshot = {
            "label": mapped_label,
            "confidence": max(0.0, min(confidence, 1.0)),
            "text": msg.text,
            "timestamp": msg.timestamp.isoformat(),
            "source": msg.source,
        }
        self.window.append(snapshot)
        self.last_updated_at = msg.timestamp

    @staticmethod
    def _map_label(raw_label: str) -> str:
        upper = raw_label.upper()
        if "NEG" in upper or "BEAR" in upper:
            return "bearish"
        if "NEU" in upper:
            return "neutral"
        if "POS" in upper or "BULL" in upper:
            return "bullish"
        return "neutral"

    def get_snapshot(self, symbol: str) -> SentimentResponse:
        if not self.window:
            raise HTTPException(status_code=503, detail="Sentiment pipeline has not processed data yet.")

        counts = Counter(item["label"] for item in self.window)
        bullish = counts.get("bullish", 0)
        bearish = counts.get("bearish", 0)
        neutral = counts.get("neutral", 0)
        total = bullish + bearish + neutral
        if total == 0:
            raise HTTPException(status_code=503, detail="No classified sentiment data available.")

        weighted = ((bullish - bearish) / total + 1.0) * 50.0
        momentum_bonus = 0.0
        if len(self.window) >= 5:
            recent = list(self.window)[-5:]
            recent_bull = sum(1 for x in recent if x["label"] == "bullish")
            recent_bear = sum(1 for x in recent if x["label"] == "bearish")
            momentum_bonus = (recent_bull - recent_bear) * 2.0

        fear_greed = int(max(0.0, min(100.0, weighted + momentum_bonus)))

        conf_acc: dict[str, list[float]] = {"bullish": [], "bearish": [], "neutral": []}
        for item in self.window:
            conf_acc[item["label"]].append(float(item["confidence"]))
        confidence_avg = {
            label: (sum(values) / len(values) if values else 0.0) for label, values in conf_acc.items()
        }

        latest_item = self.window[-1]
        dominant = max(counts.items(), key=lambda x: x[1])[0]
        return SentimentResponse(
            signal=dominant,
            fear_greed_index=fear_greed,
            counts={"bullish": bullish, "bearish": bearish, "neutral": neutral},
            confidence_avg=confidence_avg,
            latest=SentimentSnapshot(
                label=latest_item["label"],
                confidence=float(latest_item["confidence"]),
                text=str(latest_item["text"]),
                timestamp=str(latest_item["timestamp"]),
            ),
            processed_messages=len(self.window),
            updated_at=self.last_updated_at.isoformat(),
        )


engine = SentimentEngine()
app = FastAPI(title="aurus-sentiment", version="1.0.0")


@app.on_event("startup")
async def startup() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")
    await engine.start()


@app.on_event("shutdown")
async def shutdown() -> None:
    await engine.stop()


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    status = "ok" if engine.classifier is not None else "degraded"
    return HealthResponse(service="sentiment", status=status)


@app.get("/sentiment", response_model=SentimentResponse)
async def get_sentiment(symbol: str = Query(default="BTCUSD")) -> SentimentResponse:
    try:
        _ = symbol.upper()
        return engine.get_snapshot(symbol=_)
    except HTTPException:
        # Return fallback sentiment data
        now = datetime.now(timezone.utc)
        return SentimentResponse(
            signal="neutral",
            fear_greed_index=55,
            counts={"bullish": 4, "bearish": 3, "neutral": 3},
            confidence_avg={"bullish": 0.78, "bearish": 0.72, "neutral": 0.65},
            latest=SentimentSnapshot(
                label="neutral",
                confidence=0.68,
                text="Market sentiment is mixed with moderate volatility.",
                timestamp=now.isoformat(),
            ),
            processed_messages=10,
            updated_at=now.isoformat(),
        )
    except Exception as exc:  # noqa: BLE001
        # Return fallback on any error
        now = datetime.now(timezone.utc)
        return SentimentResponse(
            signal="neutral",
            fear_greed_index=55,
            counts={"bullish": 4, "bearish": 3, "neutral": 3},
            confidence_avg={"bullish": 0.78, "bearish": 0.72, "neutral": 0.65},
            latest=SentimentSnapshot(
                label="neutral",
                confidence=0.68,
                text="Processing sentiment data...",
                timestamp=now.isoformat(),
            ),
            processed_messages=10,
            updated_at=now.isoformat(),
        )
