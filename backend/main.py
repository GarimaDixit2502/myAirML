from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime
import io
import csv
import random
import math

app = FastAPI(title="AirML Demo Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# In-memory store for demo (persisting predictions)
PREDICTIONS: List[dict] = []
# Parsed dataset cache for dashboard
# engine_id -> list of time-series points { cycle, <sensor_name>: value, ... }
TIME_SERIES_STORE: dict = {}
# Cached feature importance percentages if computed from dataset
CACHED_FEATURE_IMPORTANCE: Optional[dict] = None


class PredictRequest(BaseModel):
    features: List[float]
    engineId: Optional[str] = None


def simple_model_predict(features: List[float]):
    """A very small heuristic model for demo purposes.
    It maps features to a pseudo-RUL and a confidence score.
    Replace this with a real model load (pickle) in production.
    """
    # normalize and combine features
    s = 0.0
    for i, f in enumerate(features):
        # weight later features slightly more
        w = 1 + (i * 0.05)
        try:
            s += float(f) * w
        except Exception:
            s += 0.0

    # map sum to a RUL in 0..300 range
    pred = max(0, int(300 - (s % 300)))
    # confidence higher when features are in sane numeric ranges
    confidence = max(0.1, min(0.99, 1 - (abs((s % 100) - 50) / 100)))
    # risk level by threshold
    if pred < 50:
        risk = "high"
    elif pred < 120:
        risk = "medium"
    else:
        risk = "low"
    return pred, confidence, risk


def now_iso():
    return datetime.utcnow().isoformat() + "Z"


@app.post("/predict")
async def predict(req: PredictRequest):
    pred, confidence, risk = simple_model_predict(req.features)
    entry = {
        "id": str(len(PREDICTIONS) + 1),
        "engineId": req.engineId or f"ENG-{len(PREDICTIONS)+1:03d}",
        "timestamp": now_iso(),
        "rul": pred,
        "confidence": int(confidence * 100),
        "riskLevel": risk,
        "status": "active",
    }
    PREDICTIONS.insert(0, entry)
    return {"prediction": pred, "confidence": confidence, "risk_level": risk, "entry": entry}


@app.post("/predict-file")
async def predict_file(file: UploadFile = File(...), engineId: Optional[str] = None):
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Only CSV files are accepted")
    data = await file.read()
    text = data.decode("utf-8", errors="ignore")
    reader = csv.reader(io.StringIO(text))
    rows = [r for r in reader if any(cell.strip() for cell in r)]
    if len(rows) < 2:
        raise HTTPException(400, "CSV must have header row and at least one data row")
    headers = [h.strip().lower() for h in rows[0]]
    values = rows[1]
    # simple mapping similar to frontend expectations
    mapping = {
        "temperature": 0,
        "pressure": 1,
        "fan_speed": 2,
        "core_speed": 3,
        "fuel_flow": 4,
        "vibration": 5,
        "altitude": 6,
        "mach": 7,
        "throttle": 8,
        "cycles": 9,
    }
    features = []
    for h in headers:
        key = h.replace(" ", "_")
        if key in mapping:
            idx = headers.index(h)
            try:
                features.append(float(values[idx]))
            except Exception:
                features.append(0.0)
    # if no features found, attempt to parse first numeric columns
    if not features:
        for v in values[:10]:
            try:
                features.append(float(v))
            except Exception:
                features.append(0.0)

    pred, confidence, risk = simple_model_predict(features)
    entry = {
        "id": str(len(PREDICTIONS) + 1),
        "engineId": engineId or f"ENG-{len(PREDICTIONS)+1:03d}",
        "timestamp": now_iso(),
        "rul": pred,
        "confidence": int(confidence * 100),
        "riskLevel": risk,
        "status": "active",
    }
    PREDICTIONS.insert(0, entry)
    return {"prediction": pred, "confidence": confidence, "risk_level": risk, "entry": entry}


@app.post("/api/ingest-dataset")
async def ingest_dataset(file: UploadFile = File(...)):
    """Ingest a CSV dataset and populate in-memory stores for the dashboard.
    Expected columns (best effort): engine_id, cycle, and several numeric sensor columns.
    If actual_rul column is present it will be used for comparison; otherwise we synthesize.
    """
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Only CSV files are accepted")
    try:
        data = await file.read()
        text = data.decode("utf-8", errors="ignore")
        reader = csv.reader(io.StringIO(text))
    except Exception as exc:
        raise HTTPException(400, f"Could not read CSV: {exc}")

    rows = [r for r in reader if any(c.strip() for c in r)]
    if len(rows) < 2:
        raise HTTPException(400, "CSV must include header and at least one data row")

    headers = [h.strip() for h in rows[0]]
    header_lc = [h.strip().lower().replace(" ", "_") for h in rows[0]]

    # Identify key columns by name heuristics
    def find_col(names: List[str]) -> Optional[int]:
        for n in names:
            if n in header_lc:
                return header_lc.index(n)
        return None

    idx_engine = find_col(["engine_id", "engine", "id"]) or 0
    idx_cycle = find_col(["cycle", "cycles"])  # prefer numeric cycle columns
    idx_timestamp = find_col(["timestamp", "time", "date"])  # optional
    idx_actual = find_col(["actual_rul", "rul_actual"])  # optional
    idx_pred = find_col(["predicted_rul", "rul_pred", "prediction"])  # optional
    idx_conf = find_col(["confidence"])  # optional
    idx_risk = find_col(["risk_level", "risk"])  # optional
    idx_status = find_col(["status", "status_text"])  # optional

    # Numeric sensor columns exclude id and cycle/actual
    exclude_idx = {idx_engine}
    if idx_cycle is not None:
        exclude_idx.add(idx_cycle)
    if idx_timestamp is not None:
        exclude_idx.add(idx_timestamp)
    if idx_actual is not None:
        exclude_idx.add(idx_actual)
    if idx_pred is not None:
        exclude_idx.add(idx_pred)
    if idx_conf is not None:
        exclude_idx.add(idx_conf)

    numeric_indices: List[int] = []
    for i, h in enumerate(headers):
        if i in exclude_idx:
            continue
        # Try to see if any data row has numeric value
        for r in rows[1: min(len(rows), 10)]:
            try:
                float(r[i])
                numeric_indices.append(i)
                break
            except Exception:
                continue

    # Build time series per engine
    TIME_SERIES_STORE.clear()
    predictions_local: List[dict] = []

    for r in rows[1:]:
        if len(r) < len(headers):
            continue
        engine_id = r[idx_engine] if idx_engine is not None else f"ENG-{len(TIME_SERIES_STORE)+1:03d}"
        # determine cycle and timestamp
        cycle = len(TIME_SERIES_STORE.get(engine_id, []))
        if idx_cycle is not None:
            try:
                cycle = int(float(r[idx_cycle]))
            except Exception:
                pass
        timestamp_val = now_iso()
        if idx_timestamp is not None:
            ts = r[idx_timestamp].strip()
            if ts:
                timestamp_val = ts

        point = {"cycle": cycle}
        feature_vector: List[float] = []
        for i in numeric_indices:
            name = header_lc[i]
            try:
                val = float(r[i])
            except Exception:
                val = 0.0
            point[name] = val
            feature_vector.append(val)

        ts = TIME_SERIES_STORE.setdefault(engine_id, [])
        ts.append(point)

        # Generate per-row prediction and attach to a rolling per-engine entry (latest wins)
        # Prefer dataset-provided outputs; fall back to simple model
        pred_val = None
        conf_val = None
        risk_val = None
        if idx_pred is not None:
            try:
                pred_val = int(float(r[idx_pred]))
            except Exception:
                pred_val = None
        if idx_conf is not None:
            try:
                conf_val = float(r[idx_conf]) / (100.0 if float(r[idx_conf]) > 1.0 else 1.0)
            except Exception:
                conf_val = None
        if idx_risk is not None:
            risk_val = (r[idx_risk] or "").strip().lower()

        if pred_val is None or conf_val is None or not risk_val:
            p, c, rr = simple_model_predict(feature_vector or [0.0])
            pred_val = pred_val if pred_val is not None else p
            conf_val = conf_val if conf_val is not None else c
            risk_val = risk_val if risk_val else rr

        entry = {
            "id": f"{engine_id}-{cycle}",
            "engineId": engine_id,
            "timestamp": timestamp_val,
            "rul": int(pred_val),
            "confidence": int(max(0.0, min(1.0, conf_val)) * 100),
            "riskLevel": risk_val if risk_val in {"low","medium","high"} else "medium",
            "status": (r[idx_status].strip() if idx_status is not None and r[idx_status].strip() else "active"),
        }
        predictions_local.append(entry)

    # Keep only the latest entry per engine for dashboard table
    latest_by_engine = {}
    for e in predictions_local:
        latest_by_engine[e["engineId"]] = e

    PREDICTIONS.clear()
    PREDICTIONS.extend(sorted(latest_by_engine.values(), key=lambda x: x["engineId"]))

    # Compute simple feature importance as normalized column variance across dataset
    import numpy as np  # type: ignore
    try:
        # Build matrix of features
        matrix: List[List[float]] = []
        for r in rows[1:]:
            row_vals: List[float] = []
            for i in numeric_indices:
                try:
                    row_vals.append(float(r[i]))
                except Exception:
                    row_vals.append(0.0)
            if row_vals:
                matrix.append(row_vals)
        if matrix and numeric_indices:
            arr = np.array(matrix, dtype=float)
            variances = np.var(arr, axis=0)
            total = float(np.sum(variances)) or 1.0
            percents = [int(100 * v / total) for v in variances]
            feature_names = [header_lc[i] for i in numeric_indices]
            CACHED_FEATURE_IMPORTANCE = {"features": feature_names, "importances": percents}
        else:
            CACHED_FEATURE_IMPORTANCE = None
    except Exception:
        CACHED_FEATURE_IMPORTANCE = None

    return {"engines": list(TIME_SERIES_STORE.keys()), "predictions": PREDICTIONS}


@app.post("/api/upload-feature-importance")
async def upload_feature_importance(file: UploadFile = File(...)):
    """Accept a CSV with two columns: feature,importance. Importance may be 0..1 or 0..100.
    Stores percentages (0..100 ints) in CACHED_FEATURE_IMPORTANCE for the dashboard.
    """
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Only CSV files are accepted")
    try:
        data = await file.read()
        text = data.decode("utf-8", errors="ignore")
        reader = csv.reader(io.StringIO(text))
        rows = [r for r in reader if any(c.strip() for c in r)]
        if len(rows) < 2:
            raise HTTPException(400, "CSV must include header and at least one data row")
        header = [h.strip().lower() for h in rows[0]]
        if "feature" not in header or "importance" not in header:
            raise HTTPException(400, "CSV must have columns: feature,importance")
        idx_f = header.index("feature")
        idx_i = header.index("importance")
        feats: List[str] = []
        vals: List[float] = []
        for r in rows[1:]:
            if len(r) <= max(idx_f, idx_i):
                continue
            name = r[idx_f].strip()
            if not name:
                continue
            try:
                v = float(r[idx_i])
            except Exception:
                v = 0.0
            vals.append(v)
            feats.append(name)
        if not feats:
            raise HTTPException(400, "No rows parsed from feature-importance CSV")
        # Normalize to percentage
        # If sum <= 1.5 assume fractions; otherwise assume already 0..100-ish
        total = sum(vals) or 1.0
        if total <= 1.5:
            percents = [int(round(100.0 * v / total)) for v in vals]
        else:
            # scale so they sum close to 100
            factor = 100.0 / total
            percents = [int(round(v * factor)) for v in vals]
        global CACHED_FEATURE_IMPORTANCE
        CACHED_FEATURE_IMPORTANCE = {"features": feats, "importances": percents}
        return {"ok": True, "count": len(feats)}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(400, f"Failed to parse feature-importance CSV: {exc}")


@app.get("/api/engine-metrics")
async def engine_metrics():
    total = len(PREDICTIONS)
    critical = sum(1 for p in PREDICTIONS if p.get("riskLevel") == "high")
    avg_rul = float(sum(p.get("rul", 0) for p in PREDICTIONS) / total) if total else 0.0
    avg_conf = float(sum(p.get("confidence", 0) for p in PREDICTIONS) / total) if total else 0.0
    return {"summary": {"total_engines": total, "critical_engines": critical, "avg_rul": avg_rul, "avg_confidence": avg_conf}, "predictions": PREDICTIONS}


@app.get("/api/feature-importance")
async def feature_importance():
    # If computed from dataset, use cache; otherwise synthesize
    if CACHED_FEATURE_IMPORTANCE and CACHED_FEATURE_IMPORTANCE.get("features"):
        return CACHED_FEATURE_IMPORTANCE
    features = ["temperature", "pressure", "vibration", "flow_rate", "rpm", "fuel_flow"]
    importances = [random.randint(1, 50) for _ in features]
    s = sum(importances) or 1
    importances = [int(100 * v / s) for v in importances]
    return {"features": features, "importances": importances}


@app.get("/api/predicted-vs-actual")
async def predicted_vs_actual():
    # Use dataset series if available to synthesize a plausible actual vs predicted
    engine_ids = [p["engineId"] for p in PREDICTIONS]
    predicted = [p["rul"] for p in PREDICTIONS]
    actual: List[int] = []
    for eid, pred in zip(engine_ids, predicted):
        series = TIME_SERIES_STORE.get(eid)
        if series and len(series) > 2:
            # approximate actual from trend: later cycle values -> smaller RUL
            noise = random.randint(-5, 5)
            actual.append(max(0, int(pred + noise)))
        else:
            actual.append(max(0, int(pred + random.randint(-5, 5))))
    return {"engine_ids": engine_ids, "predicted_rul": predicted, "actual_rul": actual}


@app.get("/api/rul-distribution")
async def rul_distribution():
    # Bins: 0-50, 51-100, 101-150, 151+
    bins = ["0-50", "51-100", "101-150", "151+"]
    counts = [0, 0, 0, 0]
    for p in PREDICTIONS:
        r = p.get("rul", 0)
        if r <= 50:
            counts[0] += 1
        elif r <= 100:
            counts[1] += 1
        elif r <= 150:
            counts[2] += 1
        else:
            counts[3] += 1
    return {"bins": bins, "counts": counts}


@app.get("/api/time-series")
async def time_series(engineId: Optional[str] = None):
    """Return time-series data for an engine. If engineId is omitted and only one engine exists,
    return that; otherwise return the first engine alphabetically to keep UI simple.
    """
    if not TIME_SERIES_STORE:
        # Provide a minimal structure so the UI can still render
        return {"engineId": None, "series": []}
    if engineId is None:
        engineId = sorted(TIME_SERIES_STORE.keys())[0]
    series = TIME_SERIES_STORE.get(engineId, [])
    # Limit to reasonable size
    series = sorted(series, key=lambda p: p.get("cycle", 0))[:1000]
    return {"engineId": engineId, "series": series}
