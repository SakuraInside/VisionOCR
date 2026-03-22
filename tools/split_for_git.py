#!/usr/bin/env python3
"""
Split large files into parts < 50 MB for GitHub.
Outputs to splits/ and updates splits/manifest.json.
Run: python tools/split_for_git.py <file_path> [--chunk-mb 45]
"""
import argparse
import json
import os
import zipfile
import glob
import shutil


CHUNK_MB = 45
SPLITS_DIR = "splits"
MANIFEST_PATH = os.path.join(SPLITS_DIR, "manifest.json")


def ensure_splits_dir():
    os.makedirs(SPLITS_DIR, exist_ok=True)


def load_manifest():
    if os.path.exists(MANIFEST_PATH):
        with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"files": []}


def save_manifest(data):
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


def split_file(input_path: str, dest_rel: str, chunk_mb: int = CHUNK_MB, use_zip: bool = True):
    """Split file into parts. dest_rel = relative path for restored file (e.g. ocr-custom/model/visionocr_custom.pth)."""
    if not os.path.exists(input_path):
        raise FileNotFoundError(input_path)

    ensure_splits_dir()
    chunk_size = chunk_mb * 1024 * 1024

    # Unique base so train/data.mdb and valid/data.mdb don't overwrite each other
    base = dest_rel.replace("/", "_").replace("\\", "_")
    parts = []
    part = 1

    with open(input_path, "rb") as f:
        while True:
            chunk = f.read(chunk_size)
            if not chunk:
                break

            part_no = f"{part:03d}"
            part_name = f"{base}.part{part_no}"
            if use_zip:
                part_path = os.path.join(SPLITS_DIR, f"{part_name}.zip").replace("\\", "/")
                with zipfile.ZipFile(part_path, "w", compression=zipfile.ZIP_STORED) as z:
                    z.writestr(part_name, chunk)
            else:
                part_path = os.path.join(SPLITS_DIR, part_name)
                with open(part_path, "wb") as out:
                    out.write(chunk)

            parts.append(part_path.replace("\\", "/"))
            part += 1

    manifest = load_manifest()
    entries = [e for e in manifest["files"] if e.get("dest") != dest_rel]
    entries.append({
        "dest": dest_rel,
        "parts": parts,
        "format": "zip" if use_zip else "raw",
    })
    manifest["files"] = entries
    save_manifest(manifest)
    print(f"Done. {len(parts)} parts for {dest_rel}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input_path", help="Path to file to split")
    parser.add_argument("--dest", required=True, help="Relative destination path (e.g. ocr-custom/model/visionocr_custom.pth)")
    parser.add_argument("--chunk-mb", type=int, default=CHUNK_MB)
    parser.add_argument("--raw", action="store_true", help="Raw binary split (no zip)")
    args = parser.parse_args()

    split_file(args.input_path, args.dest, chunk_mb=args.chunk_mb, use_zip=not args.raw)


if __name__ == "__main__":
    main()
