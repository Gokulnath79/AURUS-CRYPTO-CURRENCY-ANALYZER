from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate
from langchain_openai import ChatOpenAI
from sqlalchemy import text

from shared.config import get_settings
from shared.database import engine
from shared.redis_client import redis_client

settings = get_settings()


@dataclass
class ChatContext:
    symbol: str
    redis_metrics: dict[str, Any]
    recent_alerts: list[dict[str, Any]]
    db_metrics: list[dict[str, Any]]

    def to_prompt_context(self) -> str:
        lines: list[str] = []
        lines.append(f"symbol={self.symbol}")
        lines.append(f"redis_metrics={self.redis_metrics}")
        lines.append(f"recent_alerts={self.recent_alerts}")
        lines.append(f"db_metrics={self.db_metrics}")
        return "\n".join(lines)


async def fetch_context(symbol: str) -> ChatContext:
    normalized = symbol.upper()
    redis_metrics = await redis_client.hgetall(f"processor:latest:{normalized}")
    alert_rows = await redis_client.lrange(settings.alerts_history_key, 0, 9)
    recent_alerts: list[dict[str, Any]] = []
    for row in alert_rows:
        try:
            import orjson

            payload = orjson.loads(row)
            if str(payload.get("symbol", "")).upper() == normalized:
                recent_alerts.append(payload)
        except Exception:
            continue

    db_metrics: list[dict[str, Any]] = []
    try:
        async with engine.begin() as connection:
            result = await connection.execute(
                text(
                    """
                    SELECT time, metric_name, metric_value, metric_context
                    FROM market_metrics
                    WHERE symbol = :symbol
                    ORDER BY time DESC
                    LIMIT :limit
                    """
                ),
                {"symbol": normalized, "limit": settings.chat_context_limit},
            )
            for row in result.mappings():
                db_metrics.append(
                    {
                        "time": str(row["time"]),
                        "metric_name": str(row["metric_name"]),
                        "metric_value": float(row["metric_value"]),
                        "metric_context": row["metric_context"],
                    }
                )
    except Exception:
        db_metrics = []

    return ChatContext(
        symbol=normalized,
        redis_metrics=redis_metrics,
        recent_alerts=recent_alerts,
        db_metrics=db_metrics,
    )


class RagEngine:
    def __init__(self) -> None:
        self.llm: ChatOpenAI | None = None
        if settings.openai_api_key:
            self.llm = ChatOpenAI(
                model=settings.chat_model,
                temperature=settings.chat_temperature,
                max_tokens=settings.chat_max_tokens,
                api_key=settings.openai_api_key,
            )

    async def answer(self, question: str, symbol: str) -> dict[str, Any]:
        context = await fetch_context(symbol)
        reasoning = self._build_reasoning(context)
        grounded_fallback = self._fallback_answer(question, context)

        if self.llm is None:
            return {
                "answer": grounded_fallback,
                "reasoning": reasoning,
                "source": "deterministic-rag",
                "context": {
                    "symbol": context.symbol,
                    "redis_fields": list(context.redis_metrics.keys()),
                    "db_points": len(context.db_metrics),
                    "recent_alerts": len(context.recent_alerts),
                },
            }

        prompt = ChatPromptTemplate.from_messages(
            [
                (
                    "system",
                    "You are an on-chain and market intelligence assistant. Use only provided context. "
                    "If context is missing, say so clearly. Provide concise reasoning steps.",
                ),
                (
                    "human",
                    "Question: {question}\n\nContext:\n{context}\n\n"
                    "Return:\n1) direct answer\n2) short reasoning bullet lines grounded in context",
                ),
            ]
        )
        chain = prompt | self.llm | StrOutputParser()
        response = await chain.ainvoke({"question": question, "context": context.to_prompt_context()})

        return {
            "answer": response,
            "reasoning": reasoning,
            "source": "langchain-rag",
            "context": {
                "symbol": context.symbol,
                "redis_fields": list(context.redis_metrics.keys()),
                "db_points": len(context.db_metrics),
                "recent_alerts": len(context.recent_alerts),
            },
        }

    def _build_reasoning(self, context: ChatContext) -> list[str]:
        steps: list[str] = []
        if context.redis_metrics:
            steps.append("Loaded latest real-time processor metrics from Redis.")
        else:
            steps.append("No real-time processor metrics available in Redis.")

        if context.db_metrics:
            steps.append(f"Loaded {len(context.db_metrics)} historical metric points from TimescaleDB.")
        else:
            steps.append("No historical metric points available in TimescaleDB for requested symbol.")

        if context.recent_alerts:
            steps.append(f"Incorporated {len(context.recent_alerts)} recent alert events from Redis history.")
        else:
            steps.append("No recent alert events found for requested symbol.")
        return steps

    def _fallback_answer(self, question: str, context: ChatContext) -> str:
        vwap = context.redis_metrics.get("vwap")
        spread = context.redis_metrics.get("exchange_spread")
        updated_at = context.redis_metrics.get("updated_at", datetime.now(timezone.utc).isoformat())
        trend_hint = "neutral"
        try:
            latest = context.db_metrics[0]["metric_value"] if context.db_metrics else None
            older = context.db_metrics[-1]["metric_value"] if len(context.db_metrics) > 1 else latest
            if latest is not None and older is not None:
                if latest > older:
                    trend_hint = "bullish"
                elif latest < older:
                    trend_hint = "bearish"
        except Exception:
            trend_hint = "neutral"

        return (
            f"For {context.symbol}, current VWAP={vwap or 'n/a'} and spread={spread or 'n/a'} "
            f"(updated at {updated_at}). Based on recent stored metrics and alerts, the short-term bias appears "
            f"{trend_hint}. Query interpreted: {question}"
        )
