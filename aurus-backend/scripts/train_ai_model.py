import argparse
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from services.ai.model import ModelMetadata, OhlcvTransformer, save_checkpoint


@dataclass
class TrainConfig:
    csv_path: Path
    output_path: Path
    seq_len: int
    horizon: int
    threshold: float
    epochs: int
    batch_size: int
    lr: float


def build_dataset(df: pd.DataFrame, seq_len: int, horizon: int, threshold: float) -> tuple[np.ndarray, np.ndarray]:
    feature_cols = ["open", "high", "low", "close", "volume"]
    missing = [col for col in feature_cols if col not in df.columns]
    if missing:
        raise ValueError(f"CSV missing required OHLCV columns: {missing}")

    features = df[feature_cols].astype("float32").to_numpy()
    closes = df["close"].astype("float32").to_numpy()
    samples: list[np.ndarray] = []
    labels: list[int] = []

    max_idx = len(df) - horizon
    for end_idx in range(seq_len, max_idx):
        seq = features[end_idx - seq_len : end_idx]
        current_close = closes[end_idx - 1]
        future_close = closes[end_idx + horizon - 1]
        ret = (future_close - current_close) / max(current_close, 1e-8)
        if ret > threshold:
            label = 2
        elif ret < -threshold:
            label = 0
        else:
            label = 1
        samples.append(seq)
        labels.append(label)

    if not samples:
        raise ValueError("Not enough rows to create training samples. Increase CSV size or reduce seq_len/horizon.")

    return np.stack(samples), np.array(labels, dtype=np.int64)


def split_dataset(x: np.ndarray, y: np.ndarray, train_ratio: float = 0.8) -> tuple[np.ndarray, ...]:
    split_idx = int(len(x) * train_ratio)
    return x[:split_idx], y[:split_idx], x[split_idx:], y[split_idx:]


def train(config: TrainConfig) -> None:
    df = pd.read_csv(config.csv_path)
    x, y = build_dataset(df, config.seq_len, config.horizon, config.threshold)
    x_train, y_train, x_val, y_val = split_dataset(x, y)

    mean = x_train.mean(axis=(0, 1))
    std = x_train.std(axis=(0, 1))
    std = np.where(std < 1e-8, 1.0, std)

    x_train = (x_train - mean) / std
    x_val = (x_val - mean) / std

    train_ds = TensorDataset(torch.tensor(x_train), torch.tensor(y_train))
    val_ds = TensorDataset(torch.tensor(x_val), torch.tensor(y_val))

    train_loader = DataLoader(train_ds, batch_size=config.batch_size, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=config.batch_size, shuffle=False)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = OhlcvTransformer(input_dim=5, model_dim=64, nhead=4, num_layers=3, ff_dim=128, dropout=0.1).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=config.lr)
    criterion = nn.CrossEntropyLoss()

    for epoch in range(1, config.epochs + 1):
        model.train()
        total_loss = 0.0
        for xb, yb in train_loader:
            xb, yb = xb.to(device), yb.to(device)
            optimizer.zero_grad()
            logits = model(xb)
            loss = criterion(logits, yb)
            loss.backward()
            optimizer.step()
            total_loss += float(loss.item()) * xb.size(0)

        model.eval()
        correct = 0
        total = 0
        with torch.no_grad():
            for xb, yb in val_loader:
                xb, yb = xb.to(device), yb.to(device)
                logits = model(xb)
                preds = logits.argmax(dim=1)
                correct += int((preds == yb).sum().item())
                total += int(yb.size(0))

        train_loss = total_loss / max(len(train_ds), 1)
        val_acc = correct / max(total, 1)
        print(f"epoch={epoch} train_loss={train_loss:.6f} val_acc={val_acc:.4f}")

    metadata = ModelMetadata(
        seq_len=config.seq_len,
        input_dim=5,
        model_dim=64,
        nhead=4,
        num_layers=3,
        ff_dim=128,
        dropout=0.1,
        mean=mean.astype("float64").tolist(),
        std=std.astype("float64").tolist(),
        class_names=["bearish", "neutral", "bullish"],
    )
    save_checkpoint(model=model, path=config.output_path, metadata=metadata)
    print(f"saved model checkpoint to {config.output_path}")


def parse_args() -> TrainConfig:
    parser = argparse.ArgumentParser(description="Train Transformer model for BTC OHLCV signal prediction.")
    parser.add_argument("--csv", required=True, type=Path, help="Path to OHLCV CSV file.")
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("services/ai/models/transformer_ohlcv.pt"),
        help="Output checkpoint path.",
    )
    parser.add_argument("--seq-len", type=int, default=64)
    parser.add_argument("--horizon", type=int, default=5)
    parser.add_argument("--threshold", type=float, default=0.0015)
    parser.add_argument("--epochs", type=int, default=20)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--lr", type=float, default=1e-3)

    args = parser.parse_args()
    return TrainConfig(
        csv_path=args.csv,
        output_path=args.out,
        seq_len=args.seq_len,
        horizon=args.horizon,
        threshold=args.threshold,
        epochs=args.epochs,
        batch_size=args.batch_size,
        lr=args.lr,
    )


if __name__ == "__main__":
    train(parse_args())
