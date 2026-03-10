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

        r = get_reader()
        results = r.readtext(
            img_np,
            detail=1,
            paragraph=False,
            text_threshold=0.5,
            low_text=0.35,
            link_threshold=0.4,
            contrast_ths=0.1,
            adjust_contrast=0.5,
        )

        if not results:
            return jsonify({'text': '', 'confidence': 0, 'words': []})

        words = []
        full_text_parts = []
        total_conf = 0

        for item in results:
            bbox_points, text = item[0], item[1]
            conf = item[2] if len(item) >= 3 else 0.5
            xs = [p[0] for p in bbox_points]
            ys = [p[1] for p in bbox_points]
            words.append({
                'text': text,
                'confidence': round(conf, 4),
                'bbox': {
                    'xmin': int(min(xs)),
                    'ymin': int(min(ys)),
                    'xmax': int(max(xs)),
                    'ymax': int(max(ys)),
                }
            })
            full_text_parts.append(text)
            total_conf += conf

        avg_conf = total_conf / len(results) if results else 0

        return jsonify({
            'text': ' '.join(full_text_parts),
            'confidence': round(avg_conf, 4),
            'words': words,
            'width': img.width,
            'height': img.height,
        })

    except Exception as e:
        print(f"[EasyOCR] Error: {e}", file=sys.stderr, flush=True)
        return jsonify({'error': str(e)}), 500


if __name__ == '__main__':
    print("[EasyOCR] Pre-loading model...", flush=True)
    get_reader()
    print("[EasyOCR] Server starting on port 5555...", flush=True)
    app.run(host='127.0.0.1', port=5555, debug=False)
