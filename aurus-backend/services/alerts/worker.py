from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Any

import orjson

from services.alerts.core import (
    append_history,
    evaluate_rule,
    get_rule,
    now_iso,
    should_trigger_with_cooldown,
)
from shared.config import get_settings
from shared.redis_client import redis_client

settings = get_settings()
logger = logging.getLogger("alerts-worker")


class AlertsWorker:
    def __init__(self) -> None:
        self.shutdown_event = asyncio.Event()
        self.last_full_scan_at = 0.0

    async def run(self) -> None:
        logger.info("alerts worker started")
        while not self.shutdown_event.is_set():
            try:
                item = await redis_client.brpop(settings.alerts_queue_key, timeout=2)
                if item is not None:
                    _, payload = item
                    await self._process_payload(payload)

                now_mono = asyncio.get_running_loop().time()
                if now_mono - self.last_full_scan_at >= settings.alerts_scan_interval_seconds:
                    await self._scan_all_rules()
                    self.last_full_scan_at = now_mono
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                logger.exception("worker loop failed: %s", exc)
                await asyncio.sleep(1.0)

        logger.info("alerts worker stopped")

    async def _process_payload(self, payload: str) -> None:
        try:
            msg = orjson.loads(payload)
        except Exception:  # noqa: BLE001
            return

        action = msg.get("action")
        if action != "evaluate_rule":
            return
        rule_id = str(msg.get("rule_id", "")).strip()
        if not rule_id:
            return
        await self._evaluate_rule_by_id(rule_id, source="queue")

    async def _scan_all_rules(self) -> None:
        rule_ids = await redis_client.smembers(settings.alerts_rules_set_key)
        for rule_id in rule_ids:
            await self._evaluate_rule_by_id(str(rule_id), source="scan")

    async def _evaluate_rule_by_id(self, rule_id: str, source: str) -> None:
        rule = await get_rule(rule_id)
        if not rule:
            return
        if str(rule.get("enabled", "True")).lower() != "true":
            return

        evaluation = await evaluate_rule(rule)
        if not evaluation.triggered:
            return

        if not await should_trigger_with_cooldown(rule):
            return

        symbol = rule.get("symbol", "BTCUSD")
        threshold = float(rule.get("threshold", "0"))
        metric_value = float(evaluation.metric_value or 0.0)

        history_event: dict[str, Any] = {
            "id": f"{rule_id}:{int(datetime.now(timezone.utc).timestamp())}",
            "rule_id": rule_id,
            "rule_name": rule.get("name", ""),
            "symbol": symbol,
            "rule_type": rule.get("rule_type", ""),
            "threshold": threshold,
            "metric_value": metric_value,
            "severity": rule.get("severity", "medium"),
            "status": "triggered",
            "source": source,
            "reason": evaluation.reason,
            "triggered_at": now_iso(),
        }
        await append_history(history_event)
        await redis_client.publish("alerts:events", orjson.dumps(history_event).decode())
        logger.info("alert triggered: rule_id=%s symbol=%s value=%.6f", rule_id, symbol, metric_value)


async def _main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")
    worker = AlertsWorker()
    await worker.run()


if __name__ == "__main__":
    asyncio.run(_main())
