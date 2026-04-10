from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

import orjson

from shared.config import get_settings
from shared.redis_client import redis_client

settings = get_settings()


@dataclass
class RuleEvaluation:
    triggered: bool
    metric_value: float | None
    reason: str


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def get_rule(rule_id: str) -> dict[str, str]:
    return await redis_client.hgetall(f"alerts:rule:{rule_id}")


async def save_rule(rule: dict[str, Any]) -> None:
    key = f"alerts:rule:{rule['id']}"
    mapping = {k: str(v) for k, v in rule.items()}
    await redis_client.hset(key, mapping=mapping)
    await redis_client.sadd(settings.alerts_rules_set_key, rule["id"])


async def enqueue_rule_evaluation(rule_id: str) -> None:
    payload = {"action": "evaluate_rule", "rule_id": rule_id, "requested_at": now_iso()}
    await redis_client.lpush(settings.alerts_queue_key, orjson.dumps(payload).decode())


def _parse_metric(metric_raw: str | None) -> float | None:
    if metric_raw is None:
        return None
    try:
        return float(metric_raw)
    except (TypeError, ValueError):
        return None


def _is_rule_triggered(rule_type: str, value: float | None, threshold: float) -> bool:
    if value is None:
        return False
    if rule_type == "price_above":
        return value > threshold
    if rule_type == "price_below":
        return value < threshold
    if rule_type == "spread_above":
        return value > threshold
    if rule_type == "spread_below":
        return value < threshold
    return False


async def evaluate_rule(rule: dict[str, str]) -> RuleEvaluation:
    symbol = rule.get("symbol", "BTCUSD").upper()
    rule_type = rule.get("rule_type", "")
    threshold = float(rule.get("threshold", "0"))
    metric_key = f"processor:latest:{symbol}"

    vwap_raw, spread_raw = await redis_client.hmget(metric_key, "vwap", "exchange_spread")
    vwap = _parse_metric(vwap_raw)
    spread = _parse_metric(spread_raw)

    metric_value: float | None
    if rule_type in {"price_above", "price_below"}:
        metric_value = vwap
    elif rule_type in {"spread_above", "spread_below"}:
        metric_value = spread
    else:
        return RuleEvaluation(triggered=False, metric_value=None, reason=f"unsupported rule_type={rule_type}")

    triggered = _is_rule_triggered(rule_type, metric_value, threshold)
    if not triggered:
        return RuleEvaluation(triggered=False, metric_value=metric_value, reason="condition_not_met")
    return RuleEvaluation(triggered=True, metric_value=metric_value, reason="condition_met")


async def should_trigger_with_cooldown(rule: dict[str, str]) -> bool:
    rule_id = rule["id"]
    cooldown_seconds = int(rule.get("cooldown_seconds", "60"))
    cooldown_key = f"alerts:cooldown:{rule_id}"
    now_ts = int(datetime.now(timezone.utc).timestamp())

    last_ts_raw = await redis_client.get(cooldown_key)
    if last_ts_raw is not None:
        try:
            last_ts = int(last_ts_raw)
            if now_ts - last_ts < cooldown_seconds:
                return False
        except ValueError:
            pass

    await redis_client.set(cooldown_key, str(now_ts), ex=max(cooldown_seconds, 1))
    return True


async def append_history(item: dict[str, Any]) -> None:
    payload = orjson.dumps(item).decode()
    await redis_client.lpush(settings.alerts_history_key, payload)
    await redis_client.ltrim(settings.alerts_history_key, 0, settings.alerts_history_limit - 1)


async def read_history(limit: int) -> list[dict[str, Any]]:
    rows = await redis_client.lrange(settings.alerts_history_key, 0, max(0, limit - 1))
    parsed: list[dict[str, Any]] = []
    for row in rows:
        try:
            parsed.append(orjson.loads(row))
        except Exception:
            continue
    return parsed
