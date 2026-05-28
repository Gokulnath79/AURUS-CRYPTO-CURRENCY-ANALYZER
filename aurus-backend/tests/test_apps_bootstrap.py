from services.ai.main import app as ai_app
from services.alerts.main import app as alerts_app
from services.api.main import app as api_app
from services.auth.main import app as auth_app
from services.chat.main import app as chat_app
from services.ingestion.main import app as ingestion_app
from services.processor.main import app as processor_app
from services.sentiment.main import app as sentiment_app


def test_apps_bootstrap() -> None:
    assert api_app.title == "aurus-api"
    assert ingestion_app.title == "aurus-ingestion"
    assert processor_app.title == "aurus-processor"
    assert sentiment_app.title == "aurus-sentiment"
    assert alerts_app.title == "aurus-alerts"
    assert ai_app.title == "aurus-ai"
    assert chat_app.title == "aurus-chat"
    assert auth_app.title == "aurus-auth"
