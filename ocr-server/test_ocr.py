"""
Проверка EasyOCR — запустите: python test_ocr.py
Если ошибка — увидите точное сообщение.
"""
import sys
print("Python:", sys.version, flush=True)

try:
    print("Importing EasyOCR...", flush=True)
    import easyocr
    print("  OK", flush=True)
except Exception as e:
    print(f"  FAILED: {e}", flush=True)
    print("\nУстановите: pip install easyocr", flush=True)
    sys.exit(1)

try:
    print("Loading model (en, ru)...", flush=True)
    reader = easyocr.Reader(['en', 'ru'], gpu=False)
    print("  OK", flush=True)
except Exception as e:
    print(f"  FAILED: {e}", flush=True)
    sys.exit(1)

print("\nEasyOCR работает.", flush=True)
