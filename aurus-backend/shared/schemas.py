from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    service: str = Field(..., description="Service name")
    status: str = Field(default="ok")
    timestamp: datetime = Field(default_factory=lambda: datetime.now(tz=timezone.utc))


class InsightRequest(BaseModel):
    topic: str
    horizon_minutes: int = 60


class SentimentRequest(BaseModel):
    text: str


class SentimentResponse(BaseModel):
    score: float
    label: str


class ErrorResponse(BaseModel):
    status: str = "error"
    code: str
    message: str


class SuccessResponse(BaseModel):
    status: str = "success"
    data: dict[str, Any]
