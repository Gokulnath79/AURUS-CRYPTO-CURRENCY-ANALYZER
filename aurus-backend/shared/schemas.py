from datetime import datetime, timezone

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
