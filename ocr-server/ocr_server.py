import base64
import io
import json
import os
import re
import sys

os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")

import cv2
import numpy as np

try:
    from flask import Flask, jsonify, request
    from flask_cors import CORS
    from PIL import Image
    import paddle
    from paddleocr import PaddleOCR
except ImportError as e:
    print(f"\n[ERROR] Missing OCR dependencies: {e}", file=sys.stderr)
    print("Run: cd ocr-server && pip install -r requirements.txt\n", file=sys.stderr)
    sys.exit(1)

torch = None
AutoModelForCausalLM = None
DeepseekVLV2Processor = None
DEEPSEEK_AVAILABLE = None

app = Flask(__name__)
CORS(app)

paddle_reader = None
deepseek_processor = None
deepseek_model = None
deepseek_tokenizer = None

PADDLE_LANG = (os.getenv("VISIONOCR_PADDLE_LANG") or "en").strip() or "en"
PADDLE_DET_LIMIT_SIDE_LEN = int((os.getenv("VISIONOCR_DET_LIMIT_SIDE_LEN") or "960").strip() or "960")
PADDLE_REC_BATCH_NUM = int((os.getenv("VISIONOCR_REC_BATCH_NUM") or "6").strip() or "6")

DEEPSEEK_MODEL = (os.getenv("VISIONOCR_DEEPSEEK_MODEL") or "deepseek-ai/deepseek-vl2-tiny").strip() or "deepseek-ai/deepseek-vl2-tiny"
DEEPSEEK_DEVICE = (os.getenv("VISIONOCR_DEEPSEEK_DEVICE") or "auto").strip().lower() or "auto"
DEEPSEEK_MAX_NEW_TOKENS = int((os.getenv("VISIONOCR_DEEPSEEK_MAX_NEW_TOKENS") or "96").strip() or "96")
DEEPSEEK_PROMPT = (
    "<image>\n"
    "Analyze this image. Detect any characters, serial numbers, labels, or text on objects. "
    "Return only compact JSON with keys 'text', 'object', 'confidence', and optional 'box'. "
    "'confidence' must be a number from 0 to 1. "
    "'box' must be an object with integer ymin, xmin, ymax, xmax normalized to 0-1000. "
    "If no text is visible, return {\"text\":\"\",\"object\":\"\",\"confidence\":0}."
)

OCR_ANGLES = [0, 90, 180, 270]
OCR_MIRRORS = [False, True]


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


def _paddle_gpu_enabled():
    gpu_env = (os.getenv("VISIONOCR_GPU") or "auto").strip().lower()
    if gpu_env in ("0", "false", "no", "off", "cpu"):
        return False
    if gpu_env in ("1", "true", "yes", "on", "gpu"):
        return bool(paddle.device.is_compiled_with_cuda())
    return bool(paddle.device.is_compiled_with_cuda())


def get_paddle_reader():
    global paddle_reader
    if paddle_reader is None:
        use_gpu = _paddle_gpu_enabled()
        print(f"[PaddleOCR] Loading model (gpu={use_gpu}, lang={PADDLE_LANG})...", flush=True)
        paddle_reader = PaddleOCR(
            use_angle_cls=False,
            lang=PADDLE_LANG,
            use_gpu=use_gpu,
            show_log=False,
            det_limit_side_len=PADDLE_DET_LIMIT_SIDE_LEN,
            rec_batch_num=PADDLE_REC_BATCH_NUM,
        )
        print("[PaddleOCR] Model loaded.", flush=True)
    return paddle_reader


def _rotate_image(img_np, angle):
    pil_img = Image.fromarray(img_np)
    rotated = pil_img.rotate(-angle, expand=True, resample=Image.BICUBIC)
    return np.array(rotated)


def _mirror_image(img_np):
    return cv2.flip(img_np, 1)


def _preprocess_variant(img_np):
    gray = cv2.cvtColor(img_np, cv2.COLOR_RGB2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
    enhanced = cv2.cvtColor(clahe, cv2.COLOR_GRAY2RGB)
    return cv2.addWeighted(img_np, 0.55, enhanced, 0.45, 0)


def _transform_bbox_to_original(bbox, angle, orig_w, orig_h):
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


def _unmirror_bbox(bbox, mirrored_w):
    return {
        "xmin": max(0, mirrored_w - 1 - bbox["xmax"]),
        "ymin": bbox["ymin"],
        "xmax": min(mirrored_w, mirrored_w - 1 - bbox["xmin"]),
        "ymax": bbox["ymax"],
    }


def _run_paddle_pass(ocr_engine, img_np):
    result = ocr_engine.ocr(img_np, cls=False)
    lines = []
    if not result:
        return lines
    groups = result if isinstance(result, list) else [result]
    for group in groups:
        if not group:
            continue
        for item in group:
            if not item or len(item) < 2:
                continue
            bbox_points, rec = item[0], item[1]
            if not rec or len(rec) < 2:
                continue
            text = str(rec[0] or "").strip()
            conf = float(rec[1] or 0)
            if not text:
                continue
            lines.append((bbox_points, text, conf))
    return lines


def _text_score(text: str) -> float:
    clean = re.sub(r"\s+", "", text or "")
    if not clean:
        return 0.0
    alnum = sum(ch.isalnum() for ch in clean)
    return len(clean) + (alnum / max(1, len(clean)))


def _deepseek_runtime_ready():
    global torch, AutoModelForCausalLM, DeepseekVLV2Processor, DEEPSEEK_AVAILABLE
    if DEEPSEEK_AVAILABLE is not None:
        return DEEPSEEK_AVAILABLE
    try:
        import torch as _torch
        from transformers import AutoModelForCausalLM as _AutoModelForCausalLM
        from deepseek_vl2.models import DeepseekVLV2Processor as _DeepseekVLV2Processor

        torch = _torch
        AutoModelForCausalLM = _AutoModelForCausalLM
        DeepseekVLV2Processor = _DeepseekVLV2Processor
        DEEPSEEK_AVAILABLE = True
    except ImportError:
        DEEPSEEK_AVAILABLE = False
    return DEEPSEEK_AVAILABLE


def _get_deepseek_device():
    if not _deepseek_runtime_ready() or not torch:
        return "unavailable"
    if DEEPSEEK_DEVICE and DEEPSEEK_DEVICE != "auto":
        return DEEPSEEK_DEVICE
    return "cuda" if torch.cuda.is_available() else "cpu"


def _get_deepseek_dtype(device: str):
    if device.startswith("cuda"):
        return torch.float16
    return torch.float32


def _extract_json_object(raw_text: str):
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("empty DeepSeek response")
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if not match:
            raise
        return json.loads(match.group(0))


def _normalize_deepseek_result(parsed):
    text = str(parsed.get("text") or "").strip()
    obj = str(parsed.get("object") or "").strip()
    conf = parsed.get("confidence", 0)
    try:
        conf = float(conf)
    except (TypeError, ValueError):
        conf = 0.0
    conf = max(0.0, min(1.0, conf))
    norm = {"text": text, "object": obj, "confidence": conf}
    box = parsed.get("box")
    if isinstance(box, dict):
        try:
            norm["box"] = {
                "ymin": max(0, min(1000, int(box.get("ymin", 0)))),
                "xmin": max(0, min(1000, int(box.get("xmin", 0)))),
                "ymax": max(0, min(1000, int(box.get("ymax", 1000)))),
                "xmax": max(0, min(1000, int(box.get("xmax", 1000)))),
            }
        except (TypeError, ValueError):
            pass
    return norm


def _load_deepseek_model():
    global deepseek_processor, deepseek_model, deepseek_tokenizer
    if deepseek_processor is not None and deepseek_model is not None and deepseek_tokenizer is not None:
        return deepseek_processor, deepseek_model, deepseek_tokenizer
    if not _deepseek_runtime_ready():
        raise RuntimeError("DeepSeek-VL2 is not installed in the current Python environment.")

    device = _get_deepseek_device()
    dtype = _get_deepseek_dtype(device)
    if device.startswith("cuda"):
        torch.backends.cuda.matmul.allow_tf32 = True
        torch.backends.cudnn.benchmark = True

    print(f"[DeepSeek-VL2] Loading model {DEEPSEEK_MODEL} on {device}...", flush=True)
    deepseek_processor = DeepseekVLV2Processor.from_pretrained(DEEPSEEK_MODEL)
    deepseek_tokenizer = deepseek_processor.tokenizer
    deepseek_model = AutoModelForCausalLM.from_pretrained(
        DEEPSEEK_MODEL,
        trust_remote_code=True,
        torch_dtype=dtype,
        low_cpu_mem_usage=True,
    )
    deepseek_model = deepseek_model.to(device).eval()
    print("[DeepSeek-VL2] Model loaded.", flush=True)
    return deepseek_processor, deepseek_model, deepseek_tokenizer


def _run_deepseek_ocr(pil_image):
    try:
        processor, vl_model, tokenizer = _load_deepseek_model()
    except Exception as e:
        return None, str(e)

    conversation = [
        {"role": "<|User|>", "content": DEEPSEEK_PROMPT, "images": [pil_image]},
        {"role": "<|Assistant|>", "content": ""},
    ]

    try:
        prepare_inputs = processor(
            conversations=conversation,
            images=[pil_image],
            force_batchify=True,
            system_prompt="",
        ).to(vl_model.device)

        with torch.no_grad():
            inputs_embeds = vl_model.prepare_inputs_embeds(**prepare_inputs)
            outputs = vl_model.language.generate(
                inputs_embeds=inputs_embeds,
                attention_mask=prepare_inputs.attention_mask,
                pad_token_id=tokenizer.eos_token_id,
                bos_token_id=tokenizer.bos_token_id,
                eos_token_id=tokenizer.eos_token_id,
                max_new_tokens=DEEPSEEK_MAX_NEW_TOKENS,
                do_sample=False,
                use_cache=True,
            )
        raw_text = tokenizer.decode(outputs[0].cpu().tolist(), skip_special_tokens=False)
        parsed = _extract_json_object(raw_text)
        return _normalize_deepseek_result(parsed), None
    except Exception as e:
        return None, f"DeepSeek-VL2 failed: {e}"


@app.route("/health", methods=["GET"])
def health():
    return jsonify(
        {
            "status": "ok",
            "engine": "paddleocr",
            "paddle_lang": PADDLE_LANG,
            "paddle_gpu": _paddle_gpu_enabled(),
            "deepseek_available": _deepseek_runtime_ready(),
            "deepseek_model": DEEPSEEK_MODEL,
            "deepseek_device": _get_deepseek_device(),
        }
    )


@app.route("/ocr", methods=["POST"])
def ocr():
    try:
        data = request.get_json(force=True) or {}
        image_field = data.get("image", "")
        engine = (data.get("engine") or "").strip().lower()

        pil_img, img_np, orig_w, orig_h, _mime, _img_bytes = _open_image_from_payload(image_field)

        if engine == "deepseek":
            parsed, err = _run_deepseek_ocr(pil_img)
            if err:
                print(f"[DeepSeek-VL2] {err}", file=sys.stderr, flush=True)
                return jsonify({"error": err}), 503
            conf = max(0.0, min(1.0, float(parsed.get("confidence") or 0)))
            text = (parsed.get("text") or "").strip()
            obj = (parsed.get("object") or "").strip()
            words = []
            if text:
                box = parsed.get("box") or {}
                words.append(
                    {
                        "text": text,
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
                    "text": text,
                    "confidence": round(conf, 4),
                    "object": obj,
                    "words": words,
                    "width": orig_w,
                    "height": orig_h,
                    "engine": "deepseek",
                }
            )

        paddle_engine = get_paddle_reader()
        best = None
        best_score = -1.0
        variants = [("raw", img_np), ("enhanced", _preprocess_variant(img_np))]

        for _variant_name, variant_np in variants:
            for angle in OCR_ANGLES:
                rotated_np = variant_np if angle == 0 else _rotate_image(variant_np, angle)
                for mirrored in OCR_MIRRORS:
                    work_np = _mirror_image(rotated_np) if mirrored else rotated_np
                    raw = _run_paddle_pass(paddle_engine, work_np)
                    if not raw:
                        continue

                    full_text = " ".join(item[1] for item in raw).strip()
                    avg_conf = sum(item[2] for item in raw) / len(raw)
                    score = avg_conf * (1 + _text_score(full_text))
                    if mirrored:
                        score *= 0.96

                    if score <= best_score:
                        continue

                    best_score = score
                    words = []
                    work_h, work_w = work_np.shape[:2]
                    for bbox_points, text, conf in raw:
                        xs = [float(p[0]) for p in bbox_points]
                        ys = [float(p[1]) for p in bbox_points]
                        bbox = {
                            "xmin": int(min(xs)),
                            "ymin": int(min(ys)),
                            "xmax": int(max(xs)),
                            "ymax": int(max(ys)),
                        }
                        if mirrored:
                            bbox = _unmirror_bbox(bbox, work_w)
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
            return jsonify({"text": "", "confidence": 0, "words": [], "width": orig_w, "height": orig_h, "engine": "paddleocr"})

        return jsonify(
            {
                "text": best["text"],
                "confidence": best["confidence"],
                "words": best["words"],
                "width": orig_w,
                "height": orig_h,
                "engine": "paddleocr",
            }
        )
    except Exception as e:
        print(f"[OCR] Error: {e}", file=sys.stderr, flush=True)
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    preload = os.getenv("VISIONOCR_PRELOAD_PADDLEOCR", "1").strip().lower()
    if preload in ("0", "false", "no", "off"):
        print("[PaddleOCR] Skipping preload (VISIONOCR_PRELOAD_PADDLEOCR=0)", flush=True)
    else:
        print("[PaddleOCR] Pre-loading model...", flush=True)
        get_paddle_reader()
    port = int((os.getenv("OCR_SERVER_PORT") or "5555").strip() or "5555")
    print(f"[OCR] Server starting on port {port}...", flush=True)
    app.run(host="127.0.0.1", port=port, debug=False)
