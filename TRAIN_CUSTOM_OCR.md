# Custom OCR Training (EasyOCR)

This project can load a custom EasyOCR recognition model if you provide:

```
ocr-custom/
  model/
    visionocr_custom.pth
  user_network/
    visionocr_custom.py
    visionocr_custom.yaml
```

## 1) Prepare dataset splits
```
python scripts/prepare_comnist_dtrb.py --dataset datasets/comnist --out training/dtrb_data
```

This generates:
- `training/dtrb_data/gt_train.txt`
- `training/dtrb_data/gt_valid.txt`
- `training/dtrb_data/characters.txt`

## 2) Train a recognition model (DTRB)
Use the helper script:
```
scripts/train_easyocr_custom.ps1
```

It will:
- clone the DTRB repo,
- build LMDB datasets,
- start training a recognition model.

Outputs will be saved in the DTRB `saved_models` directory.

## 3) Export the model for EasyOCR
Rename the trained `.pth` to `visionocr_custom.pth` and place it in:
```
ocr-custom/model
```

You also need `visionocr_custom.py` and `visionocr_custom.yaml` in:
```
ocr-custom/user_network
```

## 4) Run OCR with the custom model
```
set VISIONOCR_CUSTOM_MODEL=visionocr_custom
set VISIONOCR_GPU=1
```

Then start the OCR server as usual. If the custom files are missing, it falls back to the default model.
