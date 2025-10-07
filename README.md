# AIRML

Run instructions

1. Install dependencies

```
npm install
```

2. Start the dev server (will run on port 3000)

```
npm start
```

The frontend expects a FastAPI backend running at http://localhost:8000 with the following endpoints:

- /api/engine-metrics
- /api/feature-importance
- /api/predicted-vs-actual
- /api/rul-distribution

The dashboard will fetch data on load and refresh every 30 seconds.

Quick demo backend (optional)

I added a small demo FastAPI server (for local development) at `backend/main.py`. To run it:

```
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

This demo exposes the same endpoints the frontend expects and will persist predictions in memory for the current run.





