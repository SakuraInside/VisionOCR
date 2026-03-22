# CoMNIST Dataset (Project)

This project stores captured symbols into a local CoMNIST-style dataset.

Structure:

```
datasets/comnist/
  images/         # captured images
  labels/         # text label per image (same basename)
  manifest.jsonl  # JSONL entries for every sample
  index.json      # hash index to avoid duplicates
```

Each `labels/*.txt` contains the recognized text (single char or small string).
Edit the label file if the OCR text is wrong.

The dataset is filled automatically when Training Mode is enabled in Settings.

Source data:
- Imported CoMNIST letters dataset (Cyrillic + Latin).
- License: Creative Commons Attribution-ShareAlike 4.0.
- Source repository:
```
https://github.com/GregVial/CoMNIST
```

Augmentation (perspective + affine):

```
python scripts/augment_comnist.py --src datasets/comnist --out datasets/comnist_aug --count 3
```

Prepare training files (EasyOCR / DTRB):
```
python scripts/prepare_comnist_dtrb.py --dataset datasets/comnist --out training/dtrb_data
```
