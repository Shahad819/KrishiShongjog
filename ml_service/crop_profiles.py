import numpy as np

SEQ_STEPS = 24       # 72 hours grouped into 24 x 3-hour blocks
WEATHER_DIM = 4      # [temp_c_mean, rain_3h_sum_mm, humidity_pct_mean, wind_gust_kmh_max]
CROP_DIM = 5         # [max_safe_temp_c, rain_sens, humidity_sens, wind_sens, perishability]
CLASSES = ["NORMAL", "HOLD", "HARVEST_EARLY"]
MODEL_VERSION = "gru-weather-v1.0"

# Default crop metadata vectors used during training and evaluation
TRAINING_CROP_PROFILES = [
    {"name": "Miniket Rice",  "vec": [36.0, 0.70, 0.60, 0.85, 0.35]},
    {"name": "BRRI Dhan 28",  "vec": [35.0, 0.75, 0.65, 0.90, 0.35]},
    {"name": "Diamond Potato","vec": [31.0, 0.85, 0.85, 0.45, 0.65]},
    {"name": "Red Tomato",    "vec": [30.0, 0.90, 0.95, 0.70, 0.95]},
    {"name": "Deshi Onion",   "vec": [33.0, 0.80, 0.90, 0.50, 0.60]},
    {"name": "Green Chili",   "vec": [33.0, 0.85, 0.80, 0.65, 0.80]},
    {"name": "Generic Crop",  "vec": [33.0, 0.75, 0.75, 0.65, 0.60]},
]


def normalize_weather_seq(seq_raw: np.ndarray) -> np.ndarray:
    """Normalizes shape (..., 24, 4) raw weather blocks into ~[0, 1]."""
    arr = np.asarray(seq_raw, dtype=np.float32).copy()
    arr[..., 0] = np.clip(arr[..., 0] / 45.0, -0.2, 1.2)  # temperature (°C)
    arr[..., 1] = np.clip(arr[..., 1] / 30.0, 0.0, 2.0)   # 3h cumulative rain (mm)
    arr[..., 2] = np.clip(arr[..., 2] / 100.0, 0.0, 1.0)  # relative humidity (%)
    arr[..., 3] = np.clip(arr[..., 3] / 100.0, 0.0, 1.5)  # max wind gust (km/h)
    return arr


def normalize_crop_vec(crop_raw: np.ndarray) -> np.ndarray:
    """Normalizes shape (..., 5) crop sensitivity metadata into ~[0, 1]."""
    arr = np.asarray(crop_raw, dtype=np.float32).copy()
    arr[..., 0] = np.clip(arr[..., 0] / 45.0, 0.0, 1.2)   # max_safe_temp_c
    arr[..., 1:] = np.clip(arr[..., 1:], 0.0, 1.0)        # sensitivity/perishability [0..1]
    return arr


def compute_agronomic_risk(seq_raw: np.ndarray, crop_vec: np.ndarray) -> float:
    """Transparent agronomic stress formula used for weak-supervision labels."""
    temp = seq_raw[:, 0]
    rain_3h = seq_raw[:, 1]
    humidity = seq_raw[:, 2]
    wind = seq_raw[:, 3]

    max_safe_temp, rain_sens, hum_sens, wind_sens, perishability = [float(x) for x in crop_vec]

    total_rain_72h = float(np.sum(rain_3h))
    peak_rain_3h = float(np.max(rain_3h))
    max_wind = float(np.max(wind))
    avg_humidity = float(np.mean(humidity))
    max_temp = float(np.max(temp))

    rain_stress = min(1.0, (total_rain_72h / 55.0) * 0.65 + (peak_rain_3h / 20.0) * 0.35) * rain_sens
    wind_stress = min(1.0, max(0.0, (max_wind - 25.0) / 45.0)) * wind_sens
    hum_stress = min(1.0, max(0.0, (avg_humidity - 68.0) / 28.0)) * (0.6 * hum_sens + 0.4 * perishability)
    heat_stress = min(1.0, max(0.0, (max_temp - max_safe_temp) / 10.0)) * (0.5 + 0.5 * perishability)
    rot_bonus = 0.12 * perishability if (total_rain_72h >= 20.0 and avg_humidity >= 80.0) else 0.0

    risk = 0.38 * rain_stress + 0.27 * wind_stress + 0.23 * hum_stress + 0.12 * heat_stress + rot_bonus
    return float(np.clip(risk, 0.0, 1.0))


def risk_to_class_index(risk: float) -> int:
    if risk >= 0.58:
        return 2  # HARVEST_EARLY
    if risk >= 0.33:
        return 1  # HOLD
    return 0      # NORMAL