import asyncio
import logging
from contextlib import suppress
from datetime import datetime, timezone
from typing import Any, Callable

import orjson
import websockets
from aiokafka import AIOKafkaProducer
from fastapi import FastAPI

from shared.config import get_settings
from shared.schemas import HealthResponse

settings = get_settings()
logger = logging.getLogger("ingestion")

PRICE_TOPIC = settings.kafka_topic_price_ticks
ORDERBOOK_TOPIC = settings.kafka_topic_orderbook_updates
MULTI_COINS = ["BTC", "ETH", "USDT", "SOL", "XRP", "BNB", "USDC", "ADA", "DOGE", "TRX", "SHIB", "BDX"]
BINANCE_SYMBOLS = [f"{coin}USDT".lower() for coin in MULTI_COINS if coin not in {"USDT", "USDC"}] + ["usdtusdc"]


class IngestionService:
    def __init__(self) -> None:
        self.producer: AIOKafkaProducer | None = None
        self.tasks: list[asyncio.Task[Any]] = []
        self.shutdown_event = asyncio.Event()
        self.last_message_at: dict[str, str | None] = {
            "binance": None,
            "coinbase": None,
            "kraken": None,
            "okx": None,
        }

    async def start(self) -> None:
        await self._start_producer_with_retry()
        self.tasks = [
            asyncio.create_task(self._binance_loop(), name="ingest-binance"),
            asyncio.create_task(self._coinbase_loop(), name="ingest-coinbase"),
            asyncio.create_task(self._kraken_loop(), name="ingest-kraken"),
            asyncio.create_task(self._okx_loop(), name="ingest-okx"),
        ]
        logger.info("ingestion service started")

    async def _start_producer_with_retry(self) -> None:
        attempt = 0
        delay_seconds = 1.0
        while not self.shutdown_event.is_set():
            attempt += 1
            producer = AIOKafkaProducer(
                bootstrap_servers=settings.kafka_bootstrap_servers,
                client_id=settings.kafka_client_id,
                value_serializer=lambda payload: orjson.dumps(payload),
            )
            try:
                logger.info(
                    "starting kafka producer (attempt=%d, bootstrap=%s)",
                    attempt,
                    settings.kafka_bootstrap_servers,
                )
                await producer.start()
                self.producer = producer
                logger.info("kafka producer connected on attempt %d", attempt)
                return
            except asyncio.CancelledError:
                with suppress(Exception):
                    await producer.stop()
                raise
            except Exception as exc:  # noqa: BLE001
                logger.warning(
                    "kafka producer bootstrap failed (attempt=%d): %s; retrying in %.1fs",
                    attempt,
                    exc,
                    delay_seconds,
                )
                with suppress(Exception):
                    await producer.stop()
                await asyncio.sleep(delay_seconds)
                delay_seconds = min(delay_seconds * 2.0, 30.0)

        raise RuntimeError("ingestion startup canceled before kafka producer connected")

    async def stop(self) -> None:
        self.shutdown_event.set()
        for task in self.tasks:
            task.cancel()
        for task in self.tasks:
            with suppress(asyncio.CancelledError):
                await task
        self.tasks.clear()
        if self.producer is not None:
            await self.producer.stop()
            self.producer = None
        logger.info("ingestion service stopped")

    async def publish_price_tick(self, exchange: str, symbol: str, payload: dict[str, Any]) -> None:
        if self.producer is None:
            return
        message = {
            "exchange": exchange,
            "symbol": symbol,
            "event_type": "price_tick",
            "ingested_at": self._utc_now(),
            **payload,
        }
        await self.producer.send_and_wait(PRICE_TOPIC, message)
        self.last_message_at[exchange] = message["ingested_at"]

    async def publish_orderbook(self, exchange: str, symbol: str, payload: dict[str, Any]) -> None:
        if self.producer is None:
            return
        message = {
            "exchange": exchange,
            "symbol": symbol,
            "event_type": "orderbook_update",
            "ingested_at": self._utc_now(),
            **payload,
        }
        await self.producer.send_and_wait(ORDERBOOK_TOPIC, message)
        self.last_message_at[exchange] = message["ingested_at"]

    async def _run_feed(
        self,
        name: str,
        url: str,
        subscribe: Callable[[Any], asyncio.Future | Any],
        on_message: Callable[[Any], asyncio.Future | Any],
    ) -> None:
        retry_seconds = 1
        while not self.shutdown_event.is_set():
            try:
                async with websockets.connect(
                    url,
                    ping_interval=20,
                    ping_timeout=20,
                    close_timeout=5,
                    max_size=2**23,
                ) as ws:
                    await subscribe(ws)
                    retry_seconds = 1
                    async for raw in ws:
                        if self.shutdown_event.is_set():
                            break
                        await on_message(raw)
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                logger.warning("%s websocket failed: %s", name, exc)
            await asyncio.sleep(retry_seconds)
            retry_seconds = min(retry_seconds * 2, 30)

    async def _binance_loop(self) -> None:
        stream_paths: list[str] = []
        for symbol in BINANCE_SYMBOLS:
            stream_paths.append(f"{symbol}@trade")
            stream_paths.append(f"{symbol}@depth@100ms")
        url = f"wss://stream.binance.com:9443/stream?streams={'/'.join(stream_paths)}"

        async def subscribe(_: Any) -> None:
            return None

        async def on_message(raw: str) -> None:
            msg = orjson.loads(raw)
            stream = msg.get("stream", "")
            data = msg.get("data", {})
            stream_symbol = stream.split("@")[0].upper()
            normalized_symbol = self._normalize_symbol(stream_symbol)
            if "trade" in stream:
                await self.publish_price_tick(
                    "binance",
                    normalized_symbol,
                    {
                        "event_time": data.get("E"),
                        "price": float(data["p"]),
                        "quantity": float(data["q"]),
                        "trade_id": data.get("t"),
                    },
                )
            elif "depth" in stream:
                bids = [[float(x[0]), float(x[1])] for x in data.get("b", [])[:10]]
                asks = [[float(x[0]), float(x[1])] for x in data.get("a", [])[:10]]
                await self.publish_orderbook(
                    "binance",
                    normalized_symbol,
                    {"event_time": data.get("E"), "bids": bids, "asks": asks},
                )

        await self._run_feed("binance", url, subscribe, on_message)

    async def _coinbase_loop(self) -> None:
        url = "wss://advanced-trade-ws.coinbase.com"

        async def subscribe(ws: Any) -> None:
            await ws.send(
                orjson.dumps(
                    {
                        "type": "subscribe",
                        "product_ids": ["BTC-USD"],
                        "channel": "ticker",
                    }
                ).decode()
            )
            await ws.send(
                orjson.dumps(
                    {
                        "type": "subscribe",
                        "product_ids": ["BTC-USD"],
                        "channel": "level2",
                    }
                ).decode()
            )

        async def on_message(raw: str) -> None:
            msg = orjson.loads(raw)
            channel = msg.get("channel")
            events = msg.get("events", [])
            if channel == "ticker":
                for event in events:
                    for ticker in event.get("tickers", []):
                        price = ticker.get("price")
                        if price is None:
                            continue
                        await self.publish_price_tick(
                            "coinbase",
                            "BTCUSD",
                            {
                                "event_time": msg.get("timestamp"),
                                "price": float(price),
                                "best_bid": float(ticker["best_bid"]) if ticker.get("best_bid") else None,
                                "best_ask": float(ticker["best_ask"]) if ticker.get("best_ask") else None,
                            },
                        )
            elif channel in {"l2_data", "level2"}:
                for event in events:
                    updates = event.get("updates", [])
                    bids: list[list[float]] = []
                    asks: list[list[float]] = []
                    for level in updates:
                        row = [float(level["price_level"]), float(level["new_quantity"])]
                        if level.get("side") == "bid":
                            bids.append(row)
                        else:
                            asks.append(row)
                    if bids or asks:
                        await self.publish_orderbook(
                            "coinbase",
                            "BTCUSD",
                            {"event_time": msg.get("timestamp"), "bids": bids[:10], "asks": asks[:10]},
                        )

        await self._run_feed("coinbase", url, subscribe, on_message)

    async def _kraken_loop(self) -> None:
        url = "wss://ws.kraken.com/v2"

        async def subscribe(ws: Any) -> None:
            await ws.send(
                orjson.dumps({"method": "subscribe", "params": {"channel": "ticker", "symbol": ["BTC/USD"]}}).decode()
            )
            await ws.send(
                orjson.dumps(
                    {
                        "method": "subscribe",
                        "params": {"channel": "book", "symbol": ["BTC/USD"], "depth": 10},
                    }
                ).decode()
            )

        async def on_message(raw: str) -> None:
            msg = orjson.loads(raw)
            if msg.get("channel") == "ticker":
                for item in msg.get("data", []):
                    last = item.get("last")
                    if last is None:
                        continue
                    await self.publish_price_tick(
                        "kraken",
                        "BTCUSD",
                        {
                            "event_time": msg.get("time_in"),
                            "price": float(last),
                            "best_bid": float(item["bid"]) if item.get("bid") else None,
                            "best_ask": float(item["ask"]) if item.get("ask") else None,
                        },
                    )
            elif msg.get("channel") == "book":
                for item in msg.get("data", []):
                    bids = [[float(x["price"]), float(x["qty"])] for x in item.get("bids", [])[:10]]
                    asks = [[float(x["price"]), float(x["qty"])] for x in item.get("asks", [])[:10]]
                    await self.publish_orderbook(
                        "kraken",
                        "BTCUSD",
                        {"event_time": msg.get("time_in"), "bids": bids, "asks": asks},
                    )

        await self._run_feed("kraken", url, subscribe, on_message)

    async def _okx_loop(self) -> None:
        url = "wss://ws.okx.com:8443/ws/v5/public"

        async def subscribe(ws: Any) -> None:
            await ws.send(
                orjson.dumps(
                    {
                        "op": "subscribe",
                        "args": [
                            {"channel": "tickers", "instId": "BTC-USDT"},
                            {"channel": "books5", "instId": "BTC-USDT"},
                        ],
                    }
                ).decode()
            )

        async def on_message(raw: str) -> None:
            msg = orjson.loads(raw)
            arg = msg.get("arg", {})
            data = msg.get("data", [])
            channel = arg.get("channel")
            if channel == "tickers":
                for item in data:
                    last = item.get("last")
                    if last is None:
                        continue
                    await self.publish_price_tick(
                        "okx",
                        "BTCUSD",
                        {
                            "event_time": item.get("ts"),
                            "price": float(last),
                            "best_bid": float(item["bidPx"]) if item.get("bidPx") else None,
                            "best_ask": float(item["askPx"]) if item.get("askPx") else None,
                        },
                    )
            elif channel == "books5":
                for item in data:
                    bids = [[float(x[0]), float(x[1])] for x in item.get("bids", [])[:10]]
                    asks = [[float(x[0]), float(x[1])] for x in item.get("asks", [])[:10]]
                    await self.publish_orderbook(
                        "okx",
                        "BTCUSD",
                        {"event_time": item.get("ts"), "bids": bids, "asks": asks},
                    )

        await self._run_feed("okx", url, subscribe, on_message)

    @staticmethod
    def _utc_now() -> str:
        return datetime.now(timezone.utc).isoformat()

    @staticmethod
    def _normalize_symbol(raw: str) -> str:
        symbol = raw.upper()
        if symbol.endswith("USDT"):
            return symbol[:-4] + "USD"
        if symbol.endswith("USDC"):
            return symbol[:-4] + "USD"
        return symbol


ingestion_service = IngestionService()
app = FastAPI(title="aurus-ingestion", version="1.0.0")


@app.on_event("startup")
async def startup() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )
    await ingestion_service.start()


@app.on_event("shutdown")
async def shutdown() -> None:
    await ingestion_service.stop()


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(service="ingestion")


@app.get("/ready")
async def ready() -> dict[str, Any]:
    streams = {}
    for exchange, ts in ingestion_service.last_message_at.items():
        streams[exchange] = "streaming" if ts else "waiting"
    overall = "ok" if all(state == "streaming" for state in streams.values()) else "degraded"
    return {
        "service": "ingestion",
        "status": overall,
        "kafka_topic_price_ticks": PRICE_TOPIC,
        "kafka_topic_orderbook_updates": ORDERBOOK_TOPIC,
        "streams": streams,
    }
