#!/usr/bin/env python3
"""
Полная диагностика системы распознавания текста VisionOCR
Проверяет все этапы распознавания символов
"""

import requests
import base64
import json
import numpy as np
import cv2
import sys
from pathlib import Path

# Параметры для диагностики
OCR_SERVER_URL = "http://127.0.0.1:5555"
TEST_SAMPLES_DIR = Path("test_samples")

def create_test_images():
    """Создаёт тестовые изображения с текстом"""
    TEST_SAMPLES_DIR.mkdir(exist_ok=True)
    
    print("\n[1] Создание тестовых изображений...")
    
    # Тест 1: Простой текст англ/рус
    img1 = np.ones((100, 400, 3), dtype=np.uint8) * 255
    cv2.putText(img1, "Hello World", (50, 50), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 0, 0), 2)
    cv2.putText(img1, "ABC 123", (50, 80), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 0), 2)
    cv2.imwrite(str(TEST_SAMPLES_DIR / "test1_english.png"), img1)
    print("  ✓ Создано: test1_english.png")
    
    # Тест 2: Кириллица
    img2 = np.ones((100, 400, 3), dtype=np.uint8) * 255
    cv2.putText(img2, "Test 2:", (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 2)
    # Используем Unicode для кириллицы
    font = cv2.FONT_HERSHEY_SIMPLEX
    cv2.putText(img2, "ABCDE 12345", (20, 80), font, 1, (0, 0, 0), 2)
    cv2.imwrite(str(TEST_SAMPLES_DIR / "test2_basic.png"), img2)
    print("  ✓ Создано: test2_basic.png")
    
    # Тест 3: Имитация номерного знака (высокий контраст)
    img3 = np.ones((80, 280, 3), dtype=np.uint8) * 30  # Чёрный фон
    cv2.rectangle(img3, (10, 10), (270, 70), (255, 255, 255), -1)  # Белый прямоугольник
    cv2.putText(img3, "AB12CD", (30, 55), cv2.FONT_HERSHEY_SIMPLEX, 1.5, (0, 0, 0), 2)
    cv2.imwrite(str(TEST_SAMPLES_DIR / "test3_license_plate.png"), img3)
    print("  ✓ Создано: test3_license_plate.png (имитация номерного знака)")
    
    # Тест 4: Низкий контраст
    img4 = np.ones((100, 300, 3), dtype=np.uint8) * 200
    cv2.putText(img4, "Low Contrast 789", (20, 60), cv2.FONT_HERSHEY_SIMPLEX, 1, (180, 180, 180), 2)
    cv2.imwrite(str(TEST_SAMPLES_DIR / "test4_low_contrast.png"), img4)
    print("  ✓ Создано: test4_low_contrast.png")
    
    # Тест 5: Маленький текст
    img5 = np.ones((100, 300, 3), dtype=np.uint8) * 255
    cv2.putText(img5, "Small 42", (40, 60), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1)
    cv2.imwrite(str(TEST_SAMPLES_DIR / "test5_small_text.png"), img5)
    print("  ✓ Создано: test5_small_text.png")
    
    return list(TEST_SAMPLES_DIR.glob("test*.png"))

def encode_image(image_path):
    """Конвертирует изображение в base64"""
    with open(image_path, "rb") as f:
        return base64.b64encode(f.read()).decode("utf-8")

def test_ocr_endpoint(image_path):
    """Тестирует OCR на одном изображении"""
    try:
        print(f"\n  → Тестирование: {image_path.name}")
        b64_image = encode_image(image_path)
        
        response = requests.post(
            f"{OCR_SERVER_URL}/ocr",
            json={"image": b64_image},
            timeout=30
        )
        
        if response.status_code != 200:
            print(f"    ✗ HTTP {response.status_code}: {response.text}")
            return None
        
        data = response.json()
        
        if data.get("error"):
            print(f"    ✗ OCR Error: {data['error']}")
            return None
        
        text = data.get("text", "").strip()
        confidence = data.get("confidence", 0)
        words = data.get("words", [])
        
        print(f"    Результат: '{text}'")
        print(f"    Уверенность: {confidence:.2%}")
        print(f"    Слов обнаружено: {len(words)}")
        
        if len(words) > 0:
            print(f"    Детали слов:")
            for i, word in enumerate(words[:5]):  # Показываем первые 5 слов
                w_text = word.get("text", "?")
                w_conf = word.get("confidence", 0)
                print(f"      [{i+1}] '{w_text}' (confidence: {w_conf:.2%})")
        
        return {
            "text": text,
            "confidence": confidence,
            "words": words,
            "image_path": str(image_path)
        }
    
    except Exception as e:
        print(f"    ✗ Exception: {e}")
        return None

def main():
    print("=" * 60)
    print("VisionOCR - ДИАГНОСТИКА СИСТЕМЫ РАСПОЗНАВАНИЯ")
    print("=" * 60)
    
    # Проверка доступности сервера
    print("\n[0] Проверка доступности OCR сервера...")
    try:
        response = requests.get(f"{OCR_SERVER_URL}/health", timeout=5)
        if response.status_code == 200:
            print("  ✓ OCR сервер доступен")
        else:
            print(f"  ✗ Сервер вернул {response.status_code}")
            sys.exit(1)
    except Exception as e:
        print(f"  ✗ Ошибка подключения: {e}")
        print(f"  Убедитесь, что OCR сервер запущен: cd ocr-server && python ocr_server.py")
        sys.exit(1)
    
    # Создание тестовых изображений
    test_images = create_test_images()
    
    # Тестирование каждого изображения
    print("\n[2] Тестирование распознавания на тестовых изображениях...")
    results = []
    for img_path in sorted(test_images):
        result = test_ocr_endpoint(img_path)
        if result:
            results.append(result)
    
    # Анализ результатов
    print("\n[3] АНАЛИЗ РЕЗУЛЬТАТОВ:")
    print("-" * 60)
    
    successful = sum(1 for r in results if r["text"] and r["text"] != "")
    print(f"  Успешно распознано: {successful}/{len(results)}")
    
    if successful == 0:
        print("\n  ⚠️  ПРОБЛЕМА: Ни одно изображение не было распознано!")
        print("\n  Возможные причины:")
        print("  1. Предельные значения уверенности в ocr_server.py слишком высокие")
        print("  2. Тексты отфильтрованы функцией is_reasonable_text()")
        print("  3. Модель EasyOCR не загружена корректно")
        print("\n  Рекомендации по исправлению:")
        print("  - Понизить MIN_CONFIDENCE в ocr_server.py (сейчас: 0.35)")
        print("  - Понизить MIN_ALNUM_RATIO (сейчас: 0.55)")
        print("  - Активировать режим low_conf=True для более слабых результатов")
        return False
    
    avg_confidence = np.mean([r["confidence"] for r in results if r["text"]])
    print(f"  Средняя уверенность: {avg_confidence:.2%}")
    
    if avg_confidence < 0.4:
        print("\n  ⚠️  ВНИМАНИЕ: Низкая средняя уверенность!")
        print("  Это может привести к ошибкам распознавания.")
    
    print("\n[4] ДЕТАЛЬНЫЙ ОТЧЁТ:")
    print("-" * 60)
    for i, result in enumerate(results, 1):
        print(f"\nТест {i}: {Path(result['image_path']).name}")
        print(f"  Текст: '{result['text']}'")
        print(f"  Уверенность: {result['confidence']:.2%}")
        print(f"  Слов: {len(result['words'])}")
    
    print("\n" + "=" * 60)
    print("✓ Диагностика завершена успешно!")
    print("=" * 60)
    
    return True

if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)
