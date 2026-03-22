import base64
import io
import os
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

try:
    from google import genai as google_genai
    from google.genai import types as genai_types

    GENAI_AVAILABLE = True
except ImportError:
    GENAI_AVAILABLE = False
    google_genai = None
    genai_types = None

app = Flask(__name__)
CORS(app)

reader = None

# Как в visionocr-hub.zip (services/geminiService.ts)
GEMINI_MODEL = (os.getenv("VISIONOCR_GEMINI_MODEL") or "gemini-3-flash-preview").strip() or "gemini-3-flash-preview"
GEMINI_PROMPT = (
    "Analyze this image. Detect any characters, serial numbers, or text on objects. "
    "Return JSON with 'text' (the string found), 'object' (description), 'confidence' (0-1), "
    "and 'box' as an object with ymin, xmin, ymax, xmax (integers 0-1000 normalized to the image size) "
    "representing the area where text was found. If no text, return empty string for text."
)
GEMINI_JSON_SCHEMA = {
    "type": "object",
    "properties": {
        "text": {"type": "string"},
        "object": {"type": "string"},
        "confidence": {"type": "number"},
        "box": {
            "type": "object",
            "properties": {
                "ymin": {"type": "integer"},
                "xmin": {"type": "integer"},
                "ymax": {"type": "integer"},
                "xmax": {"type": "integer"},
            },
            "required": ["ymin", "xmin", "ymax", "xmax"],
        },
    },
    "required": ["text", "object", "confidence"],
}

# Углы поворота для распознавания текста под любым углом (0, 90, 180, 270°)
OCR_ANGLES = [0, 90, 180, 270]


def _gemini_api_key():
    return (os.getenv("VISIONOCR_GEMINI_API_KEY") or os.getenv("GEMINI_API_KEY") or "").strip()


def gemini_configured():
    return bool(_gemini_api_key())


def _open_image_from_payload(image_field: str):
    if not image_field or not str(image_field).strip():
        raise ValueError("empty image")
    s = str(image_field).strip()
    mime = "image/jpeg"
    b64_part = s
    if s.startswith("data:"):
        header, _, b64_part = s.partition(",")
        mime = header[5:].split(";")[0].strip() or mime
    raw = base64.b64decode(b64_part)
    pil = Image.open(io.BytesIO(raw)).convert("RGB")
    w, h = pil.size
    return pil, np.array(pil), w, h, mime, raw


def _run_gemini_ocr(img_bytes: bytes, mime: str):
    if not GENAI_AVAILABLE:
        return None, "google-genai не установлен (pip install google-genai)"
    key = _gemini_api_key()
    if not key:
        return None, "Задайте VISIONOCR_GEMINI_API_KEY или GEMINI_API_KEY для режима engine=gemini"

    client = google_genai.Client(api_key=key)
    response = client.models.generate_content(
        model=GEMINI_MODEL,
        contents=[
            genai_types.Part.from_bytes(data=img_bytes, mime_type=mime or "image/jpeg"),
            GEMINI_PROMPT,
        ],
        config={
            "response_mime_type": "application/json",
            "response_json_schema": GEMINI_JSON_SCHEMA,
        },
    )
    raw_text = (response.text or "").strip()
    if not raw_text:
        return None, "Пустой ответ Gemini"
    try:
        return json.loads(raw_text), None
    except json.JSONDecodeError as e:
        return None, f"Некорректный JSON от Gemini: {e}"


def get_reader():
    global reader
    if reader is None:
        print("[EasyOCR] Loading model (first run may download weights)...", flush=True)
        try:
            reader = easyocr.Reader(["en", "ru"], gpu=False)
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
    xmin, ymin, xmax, ymax = bbox["xmin"], bbox["ymin"], bbox["xmax"], bbox["ymax"]
    if angle == 0:
        return {"xmin": xmin, "ymin": ymin, "xmax": xmax, "ymax": ymax}
    if angle == 90:
        return {
            "xmin": max(0, min(ymin, ymax)),
            "ymin": max(0, orig_h - 1 - xmax),
            "xmax": min(orig_w, max(ymin, ymax)),
            "ymax": min(orig_h, orig_h - 1 - xmin),
        }
    if angle == 180:
        return {
            "xmin": max(0, orig_w - 1 - xmax),
            "ymin": max(0, orig_h - 1 - ymax),
            "xmax": min(orig_w, orig_w - 1 - xmin),
            "ymax": min(orig_h, orig_h - 1 - ymin),
        }
    if angle == 270:
        return {
            "xmin": max(0, orig_w - 1 - ymax),
            "ymin": max(0, xmin),
            "xmax": min(orig_w, orig_w - 1 - ymin),
            "ymax": min(orig_h, xmax),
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


@app.route("/health", methods=["GET"])
def health():
    return jsonify(
        {
            "status": "ok",
            "engine": "easyocr",
            "gemini_configured": gemini_configured(),
            "gemini_sdk": GENAI_AVAILABLE,
        }
    )


@app.route("/ocr", methods=["POST"])
def ocr():
    try:
        data = request.get_json(force=True) or {}
        image_field = data.get("image", "")
        engine = (data.get("engine") or "").strip().lower()

        _pil, img_np, orig_w, orig_h, mime, img_bytes = _open_image_from_payload(image_field)

        if engine == "gemini":
            parsed, err = _run_gemini_ocr(img_bytes, mime)
            if err:
                print(f"[Gemini] {err}", file=sys.stderr, flush=True)
                return jsonify({"error": err}), 503
            conf = float(parsed.get("confidence") or 0)
            conf = max(0.0, min(1.0, conf))
            text = (parsed.get("text") or "").strip()
            obj = (parsed.get("object") or "").strip()
            words = []
            if text:
                box = parsed.get("box") or {}
                words.append(
                    {
                        "text": parsed.get("text") or "",
                        "confidence": round(conf, 4),
                        "bbox": {
                            "ymin": int(box.get("ymin", 0)),
                            "xmin": int(box.get("xmin", 0)),
                            "ymax": int(box.get("ymax", 1000)),
                            "xmax": int(box.get("xmax", 1000)),
                            "normalizedTo1000": True,
                        },
                    }
                )
            return jsonify(
                {
                    "text": parsed.get("text") or "",
                    "confidence": round(conf, 4),
                    "object": obj,
                    "words": words,
                    "width": orig_w,
                    "height": orig_h,
                    "engine": "gemini",
                }
            )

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
            full_text = " ".join(item[1] for item in raw)
            total_conf = sum(item[2] if len(item) >= 3 else 0.5 for item in raw)
            avg_conf = total_conf / len(raw)
            clean_len = len(full_text.strip().replace(" ", ""))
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
                        "xmin": int(min(xs)),
                        "ymin": int(min(ys)),
                        "xmax": int(max(xs)),
                        "ymax": int(max(ys)),
                    }
                    bbox_orig = _transform_bbox_to_original(bbox, angle, orig_w, orig_h)
                    words.append(
                        {
                            "text": text,
                            "confidence": round(conf, 4),
                            "bbox": bbox_orig,
                        }
                    )
                best = {
                    "text": full_text,
                    "confidence": round(avg_conf, 4),
                    "words": words,
                }

        if not best:
            return jsonify({"text": "", "confidence": 0, "words": [], "width": orig_w, "height": orig_h})

        return jsonify(
            {
                "text": best["text"],
                "confidence": best["confidence"],
                "words": best["words"],
                "width": orig_w,
                "height": orig_h,
                "engine": "easyocr",
            }
        )

    except Exception as e:
        print(f"[OCR] Error: {e}", file=sys.stderr, flush=True)
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    preload = os.getenv("VISIONOCR_PRELOAD_EASYOCR", "1").strip().lower()
    if preload in ("0", "false", "no", "off"):
        print("[EasyOCR] Пропуск прогрева модели (VISIONOCR_PRELOAD_EASYOCR=0)", flush=True)
    else:
        print("[EasyOCR] Pre-loading model...", flush=True)
        get_reader()
    print("[OCR] Server starting on port 5555...", flush=True)
    app.run(host="127.0.0.1", port=5555, debug=False)
