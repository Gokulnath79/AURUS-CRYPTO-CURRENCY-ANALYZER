# Aurus Backend

Real-time Bitcoin intelligence backend with Kafka ingestion, Redis caching, and TimescaleDB storage.

## Infra Stack
- FastAPI backend: `http://localhost:8000`
- Kafka broker: `localhost:9092`
- Zookeeper: `localhost:2181`
- Redis: `localhost:6379`
- TimescaleDB: `localhost:5432`

## Run
1. Copy environment:
   `Copy-Item .env.example .env`
2. Start infrastructure:
   `docker compose up --build`
3. Verify API:
   `http://localhost:8000/health`
4. Verify dependency readiness:
   `http://localhost:8000/ready`

## Local Python Setup
1. `python -m venv .venv`
2. `.\.venv\Scripts\Activate.ps1`
3. `pip install -r requirements.txt`
4. `uvicorn services.api.main:app --reload --host 0.0.0.0 --port 8000`

## AI Model Training
1. Prepare OHLCV CSV with columns: `open,high,low,close,volume`
2. Train and save transformer checkpoint:
   `python scripts/train_ai_model.py --csv data/btc_ohlcv.csv --out services/ai/models/transformer_ohlcv.pt`
3. Run AI service:
   `uvicorn services.ai.main:app --reload --host 0.0.0.0 --port 8005`
4. Inference endpoint:
   `POST http://localhost:8005/ai/signal`

## Frontend Dashboard (Next.js 14 + Tailwind)
1. `cd frontend`
2. `Copy-Item .env.local.example .env.local`
3. `npm install`
4. `npm run dev`
5. Open `http://localhost:3000`
