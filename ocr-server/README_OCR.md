# EasyOCR — установка и диагностика

## Если EasyOCR «не работает»

### 1. Установка зависимостей

```cmd
cd ocr-server
install.bat
```

Или вручную:
```cmd
cd ocr-server
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Если `python` не найден — попробуйте `py -3 -m pip install -r requirements.txt`

### 2. Проверка

```cmd
cd ocr-server
python test_ocr.py
```

Скрипт покажет:
- загружается ли EasyOCR;
- успешно ли инициализируется модель.

При ошибке — текст ошибки будет виден в консоли.

### 3. Ручной запуск OCR-сервера

```cmd
cd ocr-server
run.bat
```

Окно останется открытым, все ошибки будут отображены.

### Частые ошибки

| Ошибка | Решение |
|--------|---------|
| `python is not recognized` | Установите Python 3.8+ с python.org, отметьте «Add to PATH» |
| `No module named 'easyocr'` | Запустите `install.bat` |
| `torch` / `torchvision` errors | EasyOCR зависит от PyTorch. Попробуйте: `pip install torch torchvision` |
| Модель долго грузится при первом запуске | Нормально. EasyOCR скачивает модели (~100 МБ). Дождитесь «Model loaded.» |
| Порт 5555 занят | Закройте другое приложение на 5555 или измените порт в `ocr_server.py` и `services/ocrService.ts` |

### Контакты

После `python test_ocr.py` должно появиться: **EasyOCR работает.**
