from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import torch
import torch.nn as nn


@dataclass
class ModelMetadata:
    seq_len: int
    input_dim: int
    model_dim: int
    nhead: int
    num_layers: int
    ff_dim: int
    dropout: float
    mean: list[float]
    std: list[float]
    class_names: list[str]


class PositionalEncoding(nn.Module):
    def __init__(self, model_dim: int, max_len: int = 2048) -> None:
        super().__init__()
        position = torch.arange(max_len).unsqueeze(1).float()
        div_term = torch.exp(torch.arange(0, model_dim, 2).float() * (-torch.log(torch.tensor(10000.0)) / model_dim))

        pe = torch.zeros(max_len, model_dim)
        pe[:, 0::2] = torch.sin(position * div_term)
        pe[:, 1::2] = torch.cos(position * div_term)
        self.register_buffer("pe", pe.unsqueeze(0))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return x + self.pe[:, : x.size(1)]


class OhlcvTransformer(nn.Module):
    def __init__(
        self,
        input_dim: int = 5,
        model_dim: int = 64,
        nhead: int = 4,
        num_layers: int = 3,
        ff_dim: int = 128,
        dropout: float = 0.1,
        num_classes: int = 3,
    ) -> None:
        super().__init__()
        self.input_proj = nn.Linear(input_dim, model_dim)
        self.pos_encoding = PositionalEncoding(model_dim=model_dim)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=model_dim,
            nhead=nhead,
            dim_feedforward=ff_dim,
            dropout=dropout,
            batch_first=True,
            activation="gelu",
        )
        self.encoder = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)
        self.norm = nn.LayerNorm(model_dim)
        self.classifier = nn.Linear(model_dim, num_classes)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.input_proj(x)
        x = self.pos_encoding(x)
        x = self.encoder(x)
        x = self.norm(x[:, -1, :])
        return self.classifier(x)


def save_checkpoint(
    model: OhlcvTransformer,
    path: str | Path,
    metadata: ModelMetadata,
) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    payload: dict[str, Any] = {
        "state_dict": model.state_dict(),
        "metadata": {
            "seq_len": metadata.seq_len,
            "input_dim": metadata.input_dim,
            "model_dim": metadata.model_dim,
            "nhead": metadata.nhead,
            "num_layers": metadata.num_layers,
            "ff_dim": metadata.ff_dim,
            "dropout": metadata.dropout,
            "mean": metadata.mean,
            "std": metadata.std,
            "class_names": metadata.class_names,
        },
    }
    torch.save(payload, target)


def load_checkpoint(path: str | Path, device: torch.device) -> tuple[OhlcvTransformer, ModelMetadata]:
    checkpoint = torch.load(path, map_location=device)
    raw_meta = checkpoint["metadata"]
    metadata = ModelMetadata(
        seq_len=int(raw_meta["seq_len"]),
        input_dim=int(raw_meta["input_dim"]),
        model_dim=int(raw_meta["model_dim"]),
        nhead=int(raw_meta["nhead"]),
        num_layers=int(raw_meta["num_layers"]),
        ff_dim=int(raw_meta["ff_dim"]),
        dropout=float(raw_meta["dropout"]),
        mean=[float(v) for v in raw_meta["mean"]],
        std=[float(v) for v in raw_meta["std"]],
        class_names=[str(v) for v in raw_meta["class_names"]],
    )
    model = OhlcvTransformer(
        input_dim=metadata.input_dim,
        model_dim=metadata.model_dim,
        nhead=metadata.nhead,
        num_layers=metadata.num_layers,
        ff_dim=metadata.ff_dim,
        dropout=metadata.dropout,
        num_classes=len(metadata.class_names),
    )
    model.load_state_dict(checkpoint["state_dict"])
    model.to(device)
    model.eval()
    return model, metadata
