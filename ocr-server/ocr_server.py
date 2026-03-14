import base64
import io
import sys
import json
import numpy as np

# Early check: if EasyOCR fails to import, exit with clear message
try:
    from flask import Flask, request, jsonify
    from flask_cors import CORS
    from PIL import Image
    import easyocr
except ImportError as e:
    print(f"\n[ОШИБКА] Не установлены зависимости: {e}", file=sys.stderr)
    print("Запустите: cd ocr-server && pip install -r requirements.txt\n", file=sys.stderr)
    sys.exit(1)

app = Flask(__name__)
CORS(app)

reader = None

# Углы поворота для распознавания текста под любым углом (0, 90, 180, 270°)
OCR_ANGLES = [0, 90, 180, 270]

def get_reader():
    global reader
    if reader is None:
        print("[EasyOCR] Loading model (first run may download weights)...", flush=True)
        try:
            reader = easyocr.Reader(['en', 'ru'], gpu=False)
            print("[EasyOCR] Model loaded.", flush=True)
        except Exception as e:
            print(f"[EasyOCR] Model load failed: {e}", file=sys.stderr, flush=True)
            raise
    return reader


def _rotate_image(img_np, angle):
    """Поворот изображения на заданный угол. PIL: положительный угол = против часовой стрелки."""
    pil_img = Image.fromarray(img_np)
    rotated = pil_img.rotate(-angle, expand=True, resample=Image.BICUBIC)
    return np.array(rotated)


def _transform_bbox_to_original(bbox, angle, orig_w, orig_h):
    """Преобразование bbox из координат повёрнутого изображения в координаты оригинала."""
    xmin, ymin, xmax, ymax = bbox['xmin'], bbox['ymin'], bbox['xmax'], bbox['ymax']
    if angle == 0:
        return {'xmin': xmin, 'ymin': ymin, 'xmax': xmax, 'ymax': ymax}
    if angle == 90:
        # 90° CCW: (x,y) -> (H-1-y, x). Inverse: (rx,ry) -> (ry, H-1-rx)
        return {
            'xmin': max(0, min(ymin, ymax)),
            'ymin': max(0, orig_h - 1 - xmax),
            'xmax': min(orig_w, max(ymin, ymax)),
            'ymax': min(orig_h, orig_h - 1 - xmin),
        }
    if angle == 180:
        return {
            'xmin': max(0, orig_w - 1 - xmax),
            'ymin': max(0, orig_h - 1 - ymax),
            'xmax': min(orig_w, orig_w - 1 - xmin),
            'ymax': min(orig_h, orig_h - 1 - ymin),
        }
    if angle == 270:
        # 270° CCW: (x,y) -> (y, W-1-x). Inverse: (rx,ry) -> (W-1-ry, rx)
        return {
            'xmin': max(0, orig_w - 1 - ymax),
            'ymin': max(0, xmin),
            'xmax': min(orig_w, orig_w - 1 - ymin),
            'ymax': min(orig_h, xmax),
        }
    return bbox


def _run_ocr_at_angle(reader, img_np):
    """Запуск OCR на изображении, возвращает список (bbox_points, text, conf)."""
    results = reader.readtext(
        img_np,
        detail=1,
        paragraph=False,
        text_threshold=0.5,
        low_text=0.35,
        link_threshold=0.4,
        contrast_ths=0.1,
        adjust_contrast=0.5,
    )
    return results if results else []


@app.route('/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'engine': 'easyocr'})


@app.route('/ocr', methods=['POST'])
def ocr():
    try:
        data = request.get_json(force=True)
        image_b64 = data.get('image', '')

        if ',' in image_b64:
            image_b64 = image_b64.split(',', 1)[1]

        img_bytes = base64.b64decode(image_b64)
        img = Image.open(io.BytesIO(img_bytes)).convert('RGB')
        img_np = np.array(img)
        orig_w, orig_h = img.width, img.height

        r = get_reader()
        best = None
        best_score = -1

        for angle in OCR_ANGLES:
            if angle == 0:
                work_np = img_np
            else:
                work_np = _rotate_image(img_np, angle)
            raw = _run_ocr_at_angle(r, work_np)
            if not raw:
                continue
            full_text = ' '.join(item[1] for item in raw)
            total_conf = sum(item[2] if len(item) >= 3 else 0.5 for item in raw)
            avg_conf = total_conf / len(raw)
            clean_len = len(full_text.strip().replace(' ', ''))
            score = avg_conf * (1 + clean_len)
            if score > best_score:
                best_score = score
                words = []
                for item in raw:
                    bbox_points, text = item[0], item[1]
                    conf = item[2] if len(item) >= 3 else 0.5
                    xs = [p[0] for p in bbox_points]
                    ys = [p[1] for p in bbox_points]
                    bbox = {
                        'xmin': int(min(xs)),
                        'ymin': int(min(ys)),
                        'xmax': int(max(xs)),
                        'ymax': int(max(ys)),
                    }
                    bbox_orig = _transform_bbox_to_original(bbox, angle, orig_w, orig_h)
                    words.append({
                        'text': text,
                        'confidence': round(conf, 4),
                        'bbox': bbox_orig,
                    })
                best = {
                    'text': full_text,
                    'confidence': round(avg_conf, 4),
                    'words': words,
                }

        if not best:
            return jsonify({'text': '', 'confidence': 0, 'words': []})

        return jsonify({
            'text': best['text'],
            'confidence': best['confidence'],
            'words': best['words'],
            'width': orig_w,
            'height': orig_h,
        })

    except Exception as e:
        print(f"[EasyOCR] Error: {e}", file=sys.stderr, flush=True)
        return jsonify({'error': str(e)}), 500


if __name__ == '__main__':
    print("[EasyOCR] Pre-loading model...", flush=True)
    get_reader()
    print("[EasyOCR] Server starting on port 5555...", flush=True)
    app.run(host='127.0.0.1', port=5555, debug=False)
