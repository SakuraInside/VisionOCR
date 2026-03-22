# Custom OCR Model

Place your custom EasyOCR recognition model files here:

```
ocr-custom/
  model/
    visionocr_custom.pth
  user_network/
    visionocr_custom.py
    visionocr_custom.yaml
```

Set environment variables before запуск OCR:

```
set VISIONOCR_CUSTOM_MODEL=visionocr_custom
set VISIONOCR_GPU=1
```

Optional overrides:
```
set VISIONOCR_CUSTOM_MODEL_DIR=C:\\path\\to\\model
set VISIONOCR_CUSTOM_USER_NETWORK_DIR=C:\\path\\to\\user_network
```

If any of these files are missing, the server will fall back to the default EasyOCR model.
