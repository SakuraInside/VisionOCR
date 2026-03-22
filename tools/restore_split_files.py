#!/usr/bin/env python3
"""
Restore large files from splits/ after cloning. Run: python tools/restore_split_files.py
"""
import json
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPLITS_DIR = os.path.join(ROOT, "splits")
MANIFEST_PATH = os.path.join(SPLITS_DIR, "manifest.json")


def restore():
    if not os.path.exists(MANIFEST_PATH):
        print("No manifest.json in splits/. Nothing to restore.")
        return

    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    for entry in manifest.get("files", []):
        dest_rel = entry.get("dest")
        parts = entry.get("parts", [])
        fmt = entry.get("format", "zip")

        if not dest_rel or not parts:
            continue

        dest_path = os.path.join(ROOT, dest_rel)
        if os.path.exists(dest_path):
            print(f"[SKIP] {dest_rel} (already exists)")
            continue

        missing = [p for p in parts if not os.path.exists(os.path.normpath(os.path.join(ROOT, p.replace("\\", "/"))))]
        if missing:
            print(f"[WARN] Missing parts for {dest_rel}: {missing[:3]}...")
            continue

        os.makedirs(os.path.dirname(dest_path), exist_ok=True)

        with open(dest_path, "wb") as out:
            for part_rel in sorted(parts):
                part_path = os.path.normpath(os.path.join(ROOT, part_rel.replace("\\", "/")))
                if fmt == "zip":
                    with zipfile.ZipFile(part_path, "r") as z:
                        names = z.namelist()
                        if names:
                            out.write(z.read(names[0]))
                else:
                    with open(part_path, "rb") as f:
                        out.write(f.read())

        print(f"[OK] Restored {dest_rel}")


if __name__ == "__main__":
    os.chdir(ROOT)
    restore()
