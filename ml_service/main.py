import json
from contextlib import asynccontextmanager
from pathlib import Path
from typing import List

import numpy as np
import torch
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from crop_profiles import CLASSES, MODEL_VERSION, SEQ_STEPS, normalize_crop_vec, normalize_weather_seq
from model import WeatherHarvestGRU

ARTIFACTS_DIR = Path(__file__).parent / "artifacts"
MODEL_PATH = ARTIFACTS_DIR / "model_gru.pt"
META_PATH = ARTIFACTS_DIR / "model_meta.json"

state = {"model": None, "meta": None}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if MODEL_PATH.exists():
        model = WeatherHarvestGRU()
        model.load_state_dict(torch.load(MODEL_PATH, map_location="cpu", weights_only=True))
        model.eval()
        state["model"] = model
        if META_PATH.exists():
            state["meta"] = json.loads(META_PATH.read_text(encoding="utf-8"))
        print(f"[ML] Loaded trained GRU checkpoint: {MODEL_PATH}")
    else:
        print(f"[ML] WARNING: {MODEL_PATH} not found. Run 'python train.py' once first.")
    yield


app = FastAPI(title="ShashyaSetu Weather Harvest GRU Service", version=MODEL_VERSION, lifespan=lifespan)


class CropProfileInput(BaseModel):
    max_safe_temp_c: float = Field(default=33.0, ge=10.0, le=50.0)
    rain_sensitivity: float = Field(default=0.75, ge=0.0, le=1.0)
    humidity_sensitivity: float = Field(default=0.75, ge=0.0, le=1.0)
    wind_sensitivity: float = Field(default=0.65, ge=0.0, le=1.0)
    perishability: float = Field(default=0.60, ge=0.0, le=1.0)


class PredictRequest(BaseModel):
    sequence_24x4: List[List[float]]
    crop_profile: CropProfileInput
    crop_name: str = "Crop"


@app.get("/health")
def health():
    return {
        "status": "ok" if state["model"] is not None else "model_missing",
        "model_loaded": state["model"] is not None,
        "model_meta": state["meta"],
    }


@app.post("/predict")
def predict(req: PredictRequest):
    if state["model"] is None:
        raise HTTPException(
            status_code=503,
            detail="Model checkpoint not loaded. Run 'python train.py' once inside ml_service/.",
        )

    if len(req.sequence_24x4) != SEQ_STEPS or any(len(row) != 4 for row in req.sequence_24x4):
        raise HTTPException(status_code=400, detail=f"sequence_24x4 must have shape ({SEQ_STEPS}, 4).")

    raw_seq = np.asarray(req.sequence_24x4, dtype=np.float32)
    raw_crop = np.asarray(
        [
            req.crop_profile.max_safe_temp_c,
            req.crop_profile.rain_sensitivity,
            req.crop_profile.humidity_sensitivity,
            req.crop_profile.wind_sensitivity,
            req.crop_profile.perishability,
        ],
        dtype=np.float32,
    )

    norm_seq = torch.from_numpy(normalize_weather_seq(raw_seq)).unsqueeze(0)   # (1, 24, 4)
    norm_crop = torch.from_numpy(normalize_crop_vec(raw_crop)).unsqueeze(0)    # (1, 5)

    with torch.no_grad():
        logits, pred_risk = state["model"](norm_seq, norm_crop)
        probs = torch.softmax(logits, dim=1)[0].cpu().numpy()
        risk_score = float(np.clip(pred_risk.item(), 0.0, 1.0))

    best_idx = int(np.argmax(probs))
    recommendation = CLASSES[best_idx]

    total_rain = float(np.sum(raw_seq[:, 1]))
    avg_hum = float(np.mean(raw_seq[:, 2]))
    max_wind = float(np.max(raw_seq[:, 3]))
    max_temp = float(np.max(raw_seq[:, 0]))

    explanation = (
        f"PyTorch GRU evaluated 72h forecast for {req.crop_name} "
        f"(rain {total_rain:.1f} mm, avg humidity {avg_hum:.0f}%, peak gust {max_wind:.0f} km/h, max {max_temp:.1f}°C) "
        f"-> {recommendation} (risk {risk_score:.2f})."
    )

    return {
        "recommendation": recommendation,
        "risk_score": round(risk_score, 3),
        "probabilities": {CLASSES[i]: round(float(probs[i]), 3) for i in range(len(CLASSES))},
        "model_source": "PYTORCH_GRU",
        "model_version": (state["meta"] or {}).get("model_version", MODEL_VERSION),
        "explanation": explanation,
    }