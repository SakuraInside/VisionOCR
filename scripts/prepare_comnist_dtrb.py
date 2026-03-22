import argparse
import random
from pathlib import Path


def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--dataset", default="datasets/comnist")
    p.add_argument("--out", default="training/dtrb_data")
    p.add_argument("--valid_split", type=float, default=0.05)
    p.add_argument("--seed", type=int, default=42)
    return p.parse_args()


def main():
    args = parse_args()
    dataset = Path(args.dataset)
    images_dir = dataset / "images"
    labels_dir = dataset / "labels"
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    pairs = []
    for lbl in labels_dir.glob("*.txt"):
        text = lbl.read_text(encoding="utf-8").strip()
        if not text:
            continue
        text = text.lower()
        base = lbl.stem
        img = images_dir / f"{base}.png"
        if not img.exists():
            for ext in (".jpg", ".jpeg"):
                img = images_dir / f"{base}{ext}"
                if img.exists():
                    break
        if not img.exists():
            continue
        pairs.append((img, text))

    if not pairs:
        raise SystemExit("No image/label pairs found.")

    random.seed(args.seed)
    random.shuffle(pairs)

    valid_count = max(1, int(len(pairs) * args.valid_split))
    valid = pairs[:valid_count]
    train = pairs[valid_count:]

    def write_gt(path: Path, items):
        with path.open("w", encoding="utf-8") as f:
            for img, text in items:
                rel = img.as_posix().replace(dataset.as_posix(), "").lstrip("/")
                f.write(f"{rel}\t{text}\n")

    write_gt(out_dir / "gt_train.txt", train)
    write_gt(out_dir / "gt_valid.txt", valid)

    # Character list for training
    chars = sorted({c for _, text in pairs for c in text})
    (out_dir / "characters.txt").write_text("".join(chars), encoding="utf-8")

    print(f"pairs: {len(pairs)}")
    print(f"train: {len(train)}  valid: {len(valid)}")
    print(f"gt_train.txt, gt_valid.txt, characters.txt -> {out_dir}")


if __name__ == "__main__":
    main()
