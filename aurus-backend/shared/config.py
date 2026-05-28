from functools import lru_cache
import secrets

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    project_name: str = "Aurus Bitcoin Intelligence"
    environment: str = "development"
    log_level: str = "INFO"
    api_host: str = "0.0.0.0"
    api_port: int = 8000

    timescale_host: str = "localhost"
    timescale_port: int = 5432
    timescale_db: str = "aurus"
    timescale_user: str = "aurus"
    timescale_password: str = "aurus_password"
    database_pool_size: int = 8
    database_max_overflow: int = 4
    database_pool_timeout_seconds: int = 20

    redis_host: str = "localhost"
    redis_port: int = 6379
    redis_socket_timeout_seconds: float = 3.0
    redis_socket_connect_timeout_seconds: float = 3.0

    kafka_bootstrap_servers: str = Field(default="localhost:9092")
    kafka_client_id: str = "aurus-backend"
    kafka_processor_group_id: str = "aurus-processor-group"
    kafka_topic_price_ticks: str = "price_ticks"
    kafka_topic_orderbook_updates: str = "orderbook_updates"

    sentiment_model_name: str = "cardiffnlp/twitter-roberta-base-sentiment-latest"
    sentiment_window_size: int = 200
    sentiment_ingest_interval_seconds: float = 1.5

    alerts_queue_key: str = "alerts:queue"
    alerts_rules_set_key: str = "alerts:rules"
    alerts_history_key: str = "alerts:history"
    alerts_scan_interval_seconds: float = 5.0
    alerts_history_limit: int = 2000

    openai_api_key: str | None = None
    chat_model: str = "gpt-4o-mini"
    chat_temperature: float = 0.1
    chat_max_tokens: int = 400
    chat_context_limit: int = 30

    jwt_secret_key: str = Field(default_factory=lambda: secrets.token_urlsafe(48))
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 60 * 24
    cors_allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    supported_symbols: str = (
        "BTCUSD,ETHUSD,USDTUSD,SOLUSD,XRPUSD,BNBUSD,USDCUSD,ADAUSD,DOGEUSD,TRXUSD,SHIBUSD,BDXUSD"
    )

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+asyncpg://{self.timescale_user}:{self.timescale_password}"
            f"@{self.timescale_host}:{self.timescale_port}/{self.timescale_db}"
        )

    @property
    def redis_url(self) -> str:
        return f"redis://{self.redis_host}:{self.redis_port}/0"

    @property
    def supported_symbols_list(self) -> list[str]:
        return [s.strip().upper() for s in self.supported_symbols.split(",") if s.strip()]

    @property
    def cors_allowed_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_allowed_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
