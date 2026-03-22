import argparse
import json
import os
import random
from pathlib import Path

import cv2
import numpy as np


def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--src", default="datasets/comnist")
    p.add_argument("--out", default="datasets/comnist_aug")
    p.add_argument("--count", type=int, default=3, help="Augmentations per image")
    p.add_argument("--seed", type=int, default=42)
    return p.parse_args()


def ensure_dir(p: Path):
    p.mkdir(parents=True, exist_ok=True)


def random_perspective(img: np.ndarray, max_warp=0.12):
    h, w = img.shape[:2]
    dx = int(w * max_warp)
    dy = int(h * max_warp)

    src = np.float32([[0, 0], [w - 1, 0], [w - 1, h - 1], [0, h - 1]])
    dst = np.float32([
        [random.randint(0, dx), random.randint(0, dy)],
        [w - 1 - random.randint(0, dx), random.randint(0, dy)],
        [w - 1 - random.randint(0, dx), h - 1 - random.randint(0, dy)],
        [random.randint(0, dx), h - 1 - random.randint(0, dy)],
    ])
    m = cv2.getPerspectiveTransform(src, dst)
    return cv2.warpPerspective(img, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def random_affine(img: np.ndarray):
    h, w = img.shape[:2]
    # Allow wider rotations for angled/vertical text
    angle = random.uniform(-25, 25)
    scale = random.uniform(0.9, 1.1)
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, scale)
    return cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def random_quadrant_rotation(img: np.ndarray, p=0.35):
    if random.random() > p:
        return img
    angle = random.choice([90, 180, 270])
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def main():
    args = parse_args()
    random.seed(args.seed)

    src_root = Path(args.src)
    out_root = Path(args.out)
    out_images = out_root / "images"
    out_labels = out_root / "labels"
    ensure_dir(out_images)
    ensure_dir(out_labels)

    manifest_in = src_root / "manifest.jsonl"
    if not manifest_in.exists():
        print("manifest.jsonl not found in", src_root)
        return

    manifest_out = out_root / "manifest.jsonl"
    with open(manifest_in, "r", encoding="utf8") as fin, open(manifest_out, "w", encoding="utf8") as fout:
        for line in fin:
            line = line.strip()
            if not line:
                continue
            item = json.loads(line)
            img_path = src_root / item["image"]
            if not img_path.exists():
                continue

            img = cv2.imread(str(img_path), cv2.IMREAD_COLOR)
            if img is None:
                continue

            base = Path(img_path).stem
            label_text = item.get("text", "").strip()

            # Copy original
            out_name = f"{base}_orig{img_path.suffix}"
            cv2.imwrite(str(out_images / out_name), img)
            (out_labels / f"{base}_orig.txt").write_text(label_text, encoding="utf8")
            fout.write(json.dumps({
                "id": f"{base}_orig",
                "image": f"images/{out_name}",
                "text": label_text
            }, ensure_ascii=False) + "\n")

            for i in range(args.count):
                aug = random_perspective(img)
                aug = random_quadrant_rotation(aug)
                aug = random_affine(aug)
                out_name = f"{base}_aug{i}{img_path.suffix}"
                cv2.imwrite(str(out_images / out_name), aug)
                (out_labels / f"{base}_aug{i}.txt").write_text(label_text, encoding="utf8")
                fout.write(json.dumps({
                    "id": f"{base}_aug{i}",
                    "image": f"images/{out_name}",
                    "text": label_text
                }, ensure_ascii=False) + "\n")

    print("Augmentation done:", out_root)


if __name__ == "__main__":
    main()
