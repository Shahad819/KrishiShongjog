import torch
import torch.nn as nn
from crop_profiles import WEATHER_DIM, CROP_DIM, CLASSES


class WeatherHarvestGRU(nn.Module):
    def __init__(
        self,
        weather_dim: int = WEATHER_DIM,
        crop_dim: int = CROP_DIM,
        hidden_dim: int = 32,
        num_classes: int = len(CLASSES),
    ):
        super().__init__()
        self.gru = nn.GRU(
            input_size=weather_dim,
            hidden_size=hidden_dim,
            num_layers=1,
            batch_first=True,
        )
        self.head = nn.Sequential(
            nn.Linear(hidden_dim + crop_dim, 32),
            nn.ReLU(),
            nn.Dropout(0.15),
        )
        self.class_out = nn.Linear(32, num_classes)
        self.risk_out = nn.Linear(32, 1)

    def forward(self, weather_seq: torch.Tensor, crop_meta: torch.Tensor):
        _, h_n = self.gru(weather_seq)
        last_hidden = h_n[-1]
        combined = torch.cat([last_hidden, crop_meta], dim=1)
        features = self.head(combined)
        logits = self.class_out(features)
        risk = torch.sigmoid(self.risk_out(features)).squeeze(-1)
        return logits, risk
    