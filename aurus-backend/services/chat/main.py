from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from services.chat.rag import RagEngine
from shared.redis_client import check_redis
from shared.schemas import HealthResponse

app = FastAPI(title="aurus-chat", version="1.0.0")
rag_engine = RagEngine()


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=4000)
    symbol: str = Field(default="BTCUSD", min_length=3, max_length=20)


class ChatResponse(BaseModel):
    answer: str
    reasoning: list[str]
    source: str
    context: dict[str, Any]


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    redis_ok = await check_redis()
    return HealthResponse(service="chat", status="ok" if redis_ok else "degraded")


@app.get("/ready")
async def ready() -> dict[str, Any]:
    redis_ok = await check_redis()
    if not redis_ok:
        raise HTTPException(status_code=503, detail="Redis unavailable")
    return {"service": "chat", "status": "ready"}


@app.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest) -> ChatResponse:
    try:
        result = await rag_engine.answer(question=request.question, symbol=request.symbol.upper())
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Chat generation failed: {exc}") from exc

    return ChatResponse(
        answer=result["answer"],
        reasoning=result["reasoning"],
        source=result["source"],
        context=result["context"],
    )
