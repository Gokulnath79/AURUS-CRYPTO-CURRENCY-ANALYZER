import asyncio
import logging
from collections import defaultdict, deque
from contextlib import suppress
from datetime import datetime, timezone
from typing import Any

import orjson
from aiokafka import AIOKafkaConsumer
from fastapi import FastAPI
from sqlalchemy import text

from shared.config import get_settings
from shared.database import engine, wait_for_database
from shared.redis_client import redis_client
from shared.schemas import HealthResponse

settings = get_settings()
logger = logging.getLogger("processor")


class ProcessingService:
    def __init__(self) -> None:
        self.consumer: AIOKafkaConsumer | None = None
        self.consumer_task: asyncio.Task[Any] | None = None
        self.shutdown_event = asyncio.Event()
        self.lock = asyncio.Lock()
        self.price_windows: dict[str, deque[tuple[float, float]]] = defaultdict(lambda: deque(maxlen=500))
        self.latest_trade_prices: dict[str, dict[str, float]] = defaultdict(dict)
        self.latest_book_mid_prices: dict[str, dict[str, float]] = defaultdict(dict)
        self.latest_metrics: dict[str, dict[str, float | str]] = defaultdict(dict)

    async def start(self) -> None:
        await wait_for_database()
        await self._ensure_schema()
        await self._start_consumer_with_retry()
        self.consumer_task = asyncio.create_task(self._consume_loop(), name="processor-consumer")
        logger.info("processor service started")

    async def _start_consumer_with_retry(self) -> None:
        attempt = 0
        delay_seconds = 1.0
        while not self.shutdown_event.is_set():
            attempt += 1
            consumer = AIOKafkaConsumer(
                settings.kafka_topic_price_ticks,
                settings.kafka_topic_orderbook_updates,
                bootstrap_servers=settings.kafka_bootstrap_servers,
                client_id=settings.kafka_client_id,
                group_id=settings.kafka_processor_group_id,
                enable_auto_commit=True,
                auto_offset_reset="latest",
                value_deserializer=lambda raw: orjson.loads(raw),
            )
            try:
                logger.info(
                    "starting kafka consumer (attempt=%d, bootstrap=%s)",
                    attempt,
                    settings.kafka_bootstrap_servers,
                )
                await consumer.start()
                self.consumer = consumer
                logger.info("kafka consumer connected on attempt %d", attempt)
                return
            except asyncio.CancelledError:
                with suppress(Exception):
                    await consumer.stop()
                raise
            except Exception as exc:  # noqa: BLE001
                logger.warning(
                    "kafka consumer bootstrap failed (attempt=%d): %s; retrying in %.1fs",
                    attempt,
                    exc,
                    delay_seconds,
                )
                with suppress(Exception):
                    await consumer.stop()
                await asyncio.sleep(delay_seconds)
                delay_seconds = min(delay_seconds * 2.0, 30.0)

        raise RuntimeError("processor startup canceled before kafka consumer connected")

    async def stop(self) -> None:
        self.shutdown_event.set()
        if self.consumer_task is not None:
            self.consumer_task.cancel()
            with suppress(asyncio.CancelledError):
                await self.consumer_task
            self.consumer_task = None
        if self.consumer is not None:
            await self.consumer.stop()
            self.consumer = None
        logger.info("processor service stopped")

    async def _consume_loop(self) -> None:
        assert self.consumer is not None
        async for message in self.consumer:
            if self.shutdown_event.is_set():
                break
            payload = message.value if isinstance(message.value, dict) else {}
            topic = message.topic
            try:
                await self._process_message(topic, payload)
            except Exception as exc:  # noqa: BLE001
                logger.exception("failed to process message from %s: %s", topic, exc)

    async def _process_message(self, topic: str, payload: dict[str, Any]) -> None:
        symbol = str(payload.get("symbol", "BTCUSD")).upper()
        exchange = str(payload.get("exchange", "unknown")).lower()
        event_time = self._parse_timestamp(payload.get("ingested_at") or payload.get("event_time"))

        async with self.lock:
            if topic == settings.kafka_topic_price_ticks:
                await self._handle_price_tick(symbol, exchange, payload, event_time)
            elif topic == settings.kafka_topic_orderbook_updates:
                await self._handle_orderbook(symbol, exchange, payload, event_time)

    async def _handle_price_tick(
        self, symbol: str, exchange: str, payload: dict[str, Any], event_time: datetime
    ) -> None:
        price = self._to_float(payload.get("price"))
        if price is None:
            return

        quantity = self._to_float(payload.get("quantity"))
        if quantity is None or quantity <= 0:
            quantity = 1.0

        self.price_windows[symbol].append((price, quantity))
        self.latest_trade_prices[symbol][exchange] = price

        vwap = self._compute_vwap(symbol)
        spread = self._compute_exchange_spread(symbol)

        await self._persist_metric(
            symbol=symbol,
            metric_name="volume_weighted_price",
            metric_value=vwap,
            metric_context={"exchange_count": len(self.latest_trade_prices[symbol]), "source_topic": topic_name("price")},
            ts=event_time,
        )
        await self._persist_metric(
            symbol=symbol,
            metric_name="exchange_spread",
            metric_value=spread,
            metric_context={"exchange_count": len(self.latest_trade_prices[symbol]), "source_topic": topic_name("price")},
            ts=event_time,
        )
        self.latest_metrics[symbol] = {
            "vwap": vwap,
            "exchange_spread": spread,
            "updated_at": event_time.isoformat(),
        }

    async def _handle_orderbook(
        self, symbol: str, exchange: str, payload: dict[str, Any], event_time: datetime
    ) -> None:
        bids = payload.get("bids") or []
        asks = payload.get("asks") or []

        best_bid = self._extract_best_bid(bids)
        best_ask = self._extract_best_ask(asks)
        if best_bid is None or best_ask is None:
            return

        mid = (best_bid + best_ask) / 2.0
        self.latest_book_mid_prices[symbol][exchange] = mid
        spread = self._compute_exchange_spread(symbol)

        await self._persist_metric(
            symbol=symbol,
            metric_name="orderbook_mid_price",
            metric_value=mid,
            metric_context={"exchange": exchange, "best_bid": best_bid, "best_ask": best_ask},
            ts=event_time,
        )
        await self._persist_metric(
            symbol=symbol,
            metric_name="exchange_spread",
            metric_value=spread,
            metric_context={"exchange_count": self._spread_exchange_count(symbol), "source_topic": topic_name("orderbook")},
            ts=event_time,
        )
        latest = self.latest_metrics[symbol]
        latest["exchange_spread"] = spread
        latest["updated_at"] = event_time.isoformat()
        self.latest_metrics[symbol] = latest

    def _compute_vwap(self, symbol: str) -> float:
        rows = self.price_windows[symbol]
        if not rows:
            return 0.0
        total_notional = sum(price * qty for price, qty in rows)
        total_volume = sum(qty for _, qty in rows)
        if total_volume <= 0:
            return 0.0
        return total_notional / total_volume

    def _compute_exchange_spread(self, symbol: str) -> float:
        mids = list(self.latest_book_mid_prices[symbol].values())
        if len(mids) >= 2:
            return max(mids) - min(mids)

        prices = list(self.latest_trade_prices[symbol].values())
        if len(prices) >= 2:
            return max(prices) - min(prices)
        return 0.0

    def _spread_exchange_count(self, symbol: str) -> int:
        mids_count = len(self.latest_book_mid_prices[symbol])
        if mids_count >= 2:
            return mids_count
        return len(self.latest_trade_prices[symbol])

    async def _persist_metric(
        self,
        symbol: str,
        metric_name: str,
        metric_value: float,
        metric_context: dict[str, Any],
        ts: datetime,
    ) -> None:
        redis_key = f"processor:latest:{symbol}"
        redis_payload = {
            "symbol": symbol,
            "metric_name": metric_name,
            "metric_value": f"{metric_value:.10f}",
            "metric_context": orjson.dumps(metric_context).decode(),
            "updated_at": ts.isoformat(),
        }
        if metric_name == "volume_weighted_price":
            redis_payload["vwap"] = f"{metric_value:.10f}"
        if metric_name == "exchange_spread":
            redis_payload["exchange_spread"] = f"{metric_value:.10f}"
        await redis_client.hset(redis_key, mapping=redis_payload)
        await redis_client.expire(redis_key, 86400)

        async with engine.begin() as connection:
            await connection.execute(
                text(
                    """
                    INSERT INTO market_metrics (time, symbol, metric_name, metric_value, metric_context)
                    VALUES (:time, :symbol, :metric_name, :metric_value, CAST(:metric_context AS jsonb))
                    """
                ),
                {
                    "time": ts,
                    "symbol": symbol,
                    "metric_name": metric_name,
                    "metric_value": float(metric_value),
                    "metric_context": orjson.dumps(metric_context).decode(),
                },
            )

    async def _ensure_schema(self) -> None:
        async with engine.begin() as connection:
            await connection.execute(text("CREATE EXTENSION IF NOT EXISTS timescaledb"))
            await connection.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS market_metrics (
                        time TIMESTAMPTZ NOT NULL,
                        symbol TEXT NOT NULL,
                        metric_name TEXT NOT NULL,
                        metric_value DOUBLE PRECISION NOT NULL,
                        metric_context JSONB NOT NULL DEFAULT '{}'::jsonb
                    )
                    """
                )
            )
            await connection.execute(
                text(
                    """
                    SELECT create_hypertable('market_metrics', 'time', if_not_exists => TRUE)
                    """
                )
            )
            await connection.execute(
                text(
                    """
                    CREATE INDEX IF NOT EXISTS idx_market_metrics_symbol_time
                    ON market_metrics (symbol, time DESC)
                    """
                )
            )

    @staticmethod
    def _extract_best_bid(bids: list[Any]) -> float | None:
        best: float | None = None
        for bid in bids:
            price = ProcessingService._to_float(bid[0] if isinstance(bid, list) and bid else None)
            if price is None:
                continue
            best = price if best is None else max(best, price)
        return best

    @staticmethod
    def _extract_best_ask(asks: list[Any]) -> float | None:
        best: float | None = None
        for ask in asks:
            price = ProcessingService._to_float(ask[0] if isinstance(ask, list) and ask else None)
            if price is None:
                continue
            best = price if best is None else min(best, price)
        return best

    @staticmethod
    def _to_float(value: Any) -> float | None:
        try:
            if value is None:
                return None
            return float(value)
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _parse_timestamp(value: Any) -> datetime:
        if isinstance(value, datetime):
            return value.astimezone(timezone.utc)
        if isinstance(value, str):
            try:
                return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)
            except ValueError:
                return datetime.now(timezone.utc)
        if isinstance(value, (int, float)):
            try:
                if value > 10_000_000_000:
                    value = value / 1000.0
                return datetime.fromtimestamp(float(value), tz=timezone.utc)
            except Exception:  # noqa: BLE001
                return datetime.now(timezone.utc)
        return datetime.now(timezone.utc)


def topic_name(kind: str) -> str:
    if kind == "price":
        return settings.kafka_topic_price_ticks
    return settings.kafka_topic_orderbook_updates


service = ProcessingService()
app = FastAPI(title="aurus-processor", version="1.0.0")


@app.on_event("startup")
async def startup() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")
    await service.start()


@app.on_event("shutdown")
async def shutdown() -> None:
    await service.stop()


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(service="processor")


@app.get("/ready")
async def ready() -> dict[str, Any]:
    return {
        "service": "processor",
        "status": "ok" if service.consumer is not None else "down",
        "topics": [settings.kafka_topic_price_ticks, settings.kafka_topic_orderbook_updates],
    }


@app.get("/v1/metrics/{symbol}")
async def latest_metrics(symbol: str) -> dict[str, Any]:
    normalized = symbol.upper()
    metrics = service.latest_metrics.get(normalized, {})
    return {"symbol": normalized, "metrics": metrics}
