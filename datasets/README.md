# Dataset Export

Use the export script to create a training-ready folder with images, YOLO labels,
and a JSONL/JSON manifest.

Run (API must be running):

```
node scripts/export-dataset.cjs --out datasets/export_01 --limit 2000
```

Output structure:

```
datasets/export_01/
  images/
  labels/       # YOLO format, class 0 = text
  annotations.jsonl
  manifest.json
```

Notes:
- If `image_width`/`image_height` are missing in DB, the exporter will infer size
  from PNG/JPEG headers.
- `labels/*.txt` is empty when no bbox exists.
