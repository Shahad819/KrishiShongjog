import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import requests
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

from crop_profiles import (
    CLASSES,
    MODEL_VERSION,
    SEQ_STEPS,
    TRAINING_CROP_PROFILES,
    compute_agronomic_risk,
    normalize_crop_vec,
    normalize_weather_seq,
    risk_to_class_index,
)
from model import WeatherHarvestGRU

REGIONS = [
    ("Dhaka", 23.8103, 90.4125),
    ("Bogura", 24.8465, 89.3773),
    ("Rajshahi", 24.3745, 88.6042),
    ("Chattogram", 22.3569, 91.7832),
]

ARTIFACTS_DIR = Path(__file__).parent / "artifacts"


def aggregate_72h_to_24x4(temps, precips, hums, winds):
    """Converts 72 hourly readings into 24 x 3-hour blocks."""
    seq = np.zeros((SEQ_STEPS, 4), dtype=np.float32)
    for step in range(SEQ_STEPS):
        s, e = step * 3, (step + 1) * 3
        seq[step, 0] = float(np.mean(temps[s:e]))
        seq[step, 1] = float(np.sum(precips[s:e]))
        seq[step, 2] = float(np.mean(hums[s:e]))
        seq[step, 3] = float(np.max(winds[s:e]))
    return seq


def fetch_bangladesh_era5_windows():
    """Fetches real 2025 ERA5 hourly weather slices from Open-Meteo Archive API."""
    windows = []
    url = "https://archive-api.open-meteo.com/v1/archive"
    for name, lat, lon in REGIONS:
        try:
            resp = requests.get(
                url,
                params={
                    "latitude": lat,
                    "longitude": lon,
                    "start_date": "2025-01-01",
                    "end_date": "2025-12-31",
                    "hourly": "temperature_2m,precipitation,relative_humidity_2m,wind_gusts_10m",
                    "timezone": "Asia/Dhaka",
                },
                timeout=15,
            )
            resp.raise_for_status()
            hourly = resp.json().get("hourly", {})
            t = hourly.get("temperature_2m", [])
            p = hourly.get("precipitation", [])
            h = hourly.get("relative_humidity_2m", [])
            w = hourly.get("wind_gusts_10m", [])
            n = min(len(t), len(p), len(h), len(w))
            count = 0
            for start in range(0, n - 72, 24):
                sl_t, sl_p, sl_h, sl_w = t[start:start + 72], p[start:start + 72], h[start:start + 72], w[start:start + 72]
                if any(v is None for v in sl_t + sl_p + sl_h + sl_w):
                    continue
                windows.append(aggregate_72h_to_24x4(sl_t, sl_p, sl_h, sl_w))
                count += 1
            print(f"[ERA5] Loaded {count} real 72h windows for {name}.")
        except Exception as exc:
            print(f"[ERA5] Skipped {name} ({exc}).")
    return windows


def generate_synthetic_window(rng, regime):
    """Generates realistic 24 x 3h Bangladesh weather trajectories."""
    steps = np.arange(SEQ_STEPS, dtype=np.float32)
    diurnal = np.sin((steps - 2) * np.pi / 4.0)  # day/night swing

    if regime == "calm":
        temp = rng.uniform(18, 30) + 4.0 * diurnal + rng.normal(0, 0.7, SEQ_STEPS)
        rain = np.clip(rng.exponential(0.15, SEQ_STEPS) - 0.3, 0, 2.0)
        hum = np.clip(rng.uniform(45, 68) - 8.0 * diurnal + rng.normal(0, 3, SEQ_STEPS), 25, 85)
        wind = np.clip(rng.uniform(8, 22) + rng.normal(0, 3, SEQ_STEPS), 4, 30)
    elif regime == "drizzle":
        temp = rng.uniform(24, 32) + 2.5 * diurnal + rng.normal(0, 0.8, SEQ_STEPS)
        rain = np.clip(rng.gamma(1.6, 1.4, SEQ_STEPS), 0, 10.0)
        hum = np.clip(rng.uniform(76, 89) + rng.normal(0, 3, SEQ_STEPS), 60, 99)
        wind = np.clip(rng.uniform(20, 38) + rng.normal(0, 4, SEQ_STEPS), 10, 50)
    elif regime == "monsoon_storm":
        peak_center = rng.integers(5, 19)
        storm_wave = np.exp(-0.5 * ((steps - peak_center) / rng.uniform(2.5, 5.0)) ** 2)
        temp = rng.uniform(25, 31) + 1.5 * diurnal - 2.0 * storm_wave + rng.normal(0, 0.8, SEQ_STEPS)
        rain = np.clip(rng.uniform(8, 24) * storm_wave + rng.exponential(1.2, SEQ_STEPS), 0, 35.0)
        hum = np.clip(rng.uniform(82, 95) + 4.0 * storm_wave + rng.normal(0, 2, SEQ_STEPS), 70, 100)
        wind = np.clip(rng.uniform(35, 65) * (0.4 + 0.6 * storm_wave) + rng.normal(0, 5, SEQ_STEPS), 18, 95)
    else:  # heatwave + humid stress
        temp = rng.uniform(34, 41) + 4.5 * diurnal + rng.normal(0, 0.8, SEQ_STEPS)
        rain = np.clip(rng.exponential(0.1, SEQ_STEPS) - 0.25, 0, 1.5)
        hum = np.clip(rng.uniform(62, 82) + rng.normal(0, 4, SEQ_STEPS), 35, 96)
        wind = np.clip(rng.uniform(12, 28) + rng.normal(0, 4, SEQ_STEPS), 5, 42)

    return np.stack([temp, rain, hum, wind], axis=-1).astype(np.float32)


def build_dataset(era5_windows, seed=42):
    rng = np.random.default_rng(seed)
    weather_samples, crop_samples, y_class, y_risk = [], [], [], []

    # Pair real ERA5 windows with crop profiles
    for w in era5_windows:
        for _ in range(2):
            profile = TRAINING_CROP_PROFILES[int(rng.integers(0, len(TRAINING_CROP_PROFILES)))]
            vec = np.asarray(profile["vec"], dtype=np.float32)
            risk = float(np.clip(compute_agronomic_risk(w, vec) + rng.normal(0, 0.02), 0.0, 1.0))
            weather_samples.append(w)
            crop_samples.append(vec)
            y_risk.append(risk)
            y_class.append(risk_to_class_index(risk))

    # Add balanced synthetic scenarios so severe monsoon storms are well represented
    regimes = [("calm", 600), ("drizzle", 750), ("monsoon_storm", 850), ("heatwave", 500)]
    for regime, count in regimes:
        for _ in range(count):
            w = generate_synthetic_window(rng, regime)
            profile = TRAINING_CROP_PROFILES[int(rng.integers(0, len(TRAINING_CROP_PROFILES)))]
            vec = np.asarray(profile["vec"], dtype=np.float32)
            risk = float(np.clip(compute_agronomic_risk(w, vec) + rng.normal(0, 0.02), 0.0, 1.0))
            weather_samples.append(w)
            crop_samples.append(vec)
            y_risk.append(risk)
            y_class.append(risk_to_class_index(risk))

    X_w = normalize_weather_seq(np.stack(weather_samples))
    X_c = normalize_crop_vec(np.stack(crop_samples))
    yc = np.asarray(y_class, dtype=np.int64)
    yr = np.asarray(y_risk, dtype=np.float32)

    perm = rng.permutation(len(yc))
    return X_w[perm], X_c[perm], yc[perm], yr[perm]


def main():
    torch.manual_seed(42)
    era5_windows = fetch_bangladesh_era5_windows()
    data_source = "ERA5_PLUS_SYNTHETIC" if era5_windows else "SYNTHETIC_ONLY"

    X_w, X_c, y_class, y_risk = build_dataset(era5_windows)
    split = int(0.8 * len(y_class))

    train_ds = TensorDataset(
        torch.from_numpy(X_w[:split]),
        torch.from_numpy(X_c[:split]),
        torch.from_numpy(y_class[:split]),
        torch.from_numpy(y_risk[:split]),
    )
    val_ds = TensorDataset(
        torch.from_numpy(X_w[split:]),
        torch.from_numpy(X_c[split:]),
        torch.from_numpy(y_class[split:]),
        torch.from_numpy(y_risk[split:]),
    )

    train_loader = DataLoader(train_ds, batch_size=64, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=128)

    model = WeatherHarvestGRU()
    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)
    ce_fn = nn.CrossEntropyLoss()
    mse_fn = nn.MSELoss()

    epochs = 25
    for epoch in range(1, epochs + 1):
        model.train()
        for bw, bc, byc, byr in train_loader:
            optimizer.zero_grad()
            logits, pred_risk = model(bw, bc)
            loss = ce_fn(logits, byc) + 4.0 * mse_fn(pred_risk, byr)
            loss.backward()
            optimizer.step()

        if epoch in (1, 5, 10, 15, 20, epochs):
            model.eval()
            correct, total, abs_err = 0, 0, 0.0
            with torch.no_grad():
                for bw, bc, byc, byr in val_loader:
                    logits, pred_risk = model(bw, bc)
                    preds = torch.argmax(logits, dim=1)
                    correct += int((preds == byc).sum().item())
                    total += len(byc)
                    abs_err += float(torch.abs(pred_risk - byr).sum().item())
            print(f"Epoch {epoch:02d}/{epochs} | Val Acc: {correct / total:.3f} | Risk MAE: {abs_err / total:.4f}")

    # Final validation evaluation
    model.eval()
    correct, total, abs_err = 0, 0, 0.0
    class_counts = {name: int((y_class == i).sum()) for i, name in enumerate(CLASSES)}
    with torch.no_grad():
        for bw, bc, byc, byr in val_loader:
            logits, pred_risk = model(bw, bc)
            preds = torch.argmax(logits, dim=1)
            correct += int((preds == byc).sum().item())
            total += len(byc)
            abs_err += float(torch.abs(pred_risk - byr).sum().item())

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    model_path = ARTIFACTS_DIR / "model_gru.pt"
    meta_path = ARTIFACTS_DIR / "model_meta.json"

    torch.save(model.state_dict(), model_path)
    meta = {
        "model_version": MODEL_VERSION,
        "architecture": "PyTorch GRU(4->32) + CropMeta(5) -> DualHead(3-class, risk)",
        "classes": CLASSES,
        "data_source": data_source,
        "era5_windows_loaded": len(era5_windows),
        "total_samples": int(len(y_class)),
        "train_samples": split,
        "val_samples": total,
        "class_distribution": class_counts,
        "val_accuracy": round(correct / total, 4),
        "val_risk_mae": round(abs_err / total, 4),
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")

    print(f"\nSaved model weights to {model_path}")
    print(f"Saved metadata to {meta_path}")
    print(json.dumps(meta, indent=2))


if __name__ == "__main__":
    main()