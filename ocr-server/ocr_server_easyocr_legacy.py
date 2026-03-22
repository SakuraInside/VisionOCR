import base64
import os
import re
import sys
import traceback
import warnings
from typing import List, Tuple, Optional, Dict

import numpy as np

# CPU-only: PyTorch DataLoader warns about pin_memory without accelerator
warnings.filterwarnings("ignore", message=r".*pin_memory.*", category=UserWarning)

# Early check: if EasyOCR/OpenCV fails to import, exit with clear message
try:
    from flask import Flask, request, jsonify
    from flask_cors import CORS
    import cv2
    import easyocr
except ImportError as e:
    print(f"\n[ERROR] Missing dependencies: {e}", file=sys.stderr)
    print("Run: cd ocr-server && pip install -r requirements.txt\n", file=sys.stderr)
    sys.exit(1)

app = Flask(__name__)
CORS(app)


def _env_truthy(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in ("1", "true", "yes", "on")


# Только standard-пайплайн (~3× быстрее на CPU). Задайте VISIONOCR_FAST=1 при запуске ocr_server.
OCR_FAST_MODE = _env_truthy("VISIONOCR_FAST")

reader_custom = None
reader_default = None

# ROI detection tuning
ROI_MIN_AREA = 300  # УМЕНЬШИЛИ с 600
ROI_MAX_AREA_RATIO = 0.75  # УВЕЛИЧИЛИ с 0.6
ROI_MAX_COUNT = 32  # УВЕЛИЧИЛИ с 24
ROI_PAD = 8

# Deskew tuning
MAX_DESKEW_ANGLE = 12.0

# Result filtering / quality heuristics - УЛУЧШЕНЫ ДЛЯ НАДЕЖНОГО РАСПОЗНАВАНИЯ
MIN_CONFIDENCE = 0.2  # ПОНИЗИЛИ с 0.35
MIN_ALNUM_RATIO = 0.35  # ПОНИЗИЛИ с 0.55 - КЛЮЧЕВОЕ ИЗМЕНЕНИЕ!
MIN_ALNUM_COUNT = 0  # ПОНИЗИЛИ с 2
LOW_QUALITY_ALNUM_RATIO = 0.25  # ПОНИЗИЛИ с 0.4
LOW_QUALITY_CONFIDENCE = 0.12  # ПОНИЗИЛИ с 0.3

LATIN_ALLOWLIST = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-"
CYRILLIC_ALLOWLIST = (
    "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ"
    "абвгдеёжзийклмнопрстуфхцчшщъыьэюя"
    "0123456789-"
)

# OCR rotation handling (0/90/180/270) for vertical or angled text
ROTATION_INFO = [0, 90, 180, 270]


def get_readers():
    """
    We keep 2 readers:
    - custom reader (if custom weights/config exist)
    - default reader (always) as a fallback for bad custom outputs
    """
    global reader_custom, reader_default

    if reader_custom is None and reader_default is None:
        print("[EasyOCR] Loading models (first run may download weights)...", flush=True)
        gpu_env = os.getenv("VISIONOCR_GPU", "auto").strip().lower()
        gpu_preferred = gpu_env in ("1", "true", "yes", "on", "auto")
        if gpu_env in ("0", "false", "no", "off"):
            gpu_preferred = False

        custom = resolve_custom_model()
        if custom:
            print(f"[EasyOCR] Using custom recognition model: {custom['name']}", flush=True)

        def build_reader(use_gpu: bool, use_custom: bool):
            kwargs = {"gpu": use_gpu}
            if use_custom and custom:
                kwargs.update({
                    "model_storage_directory": custom["model_dir"],
                    "user_network_directory": custom["user_network_dir"],
                    "recog_network": custom["name"],
                    "download_enabled": True,
                })
            return easyocr.Reader(["en", "ru"], **kwargs)

        # Always build default reader.
        try:
            if gpu_preferred:
                try:
                    reader_default = build_reader(True, use_custom=False)
                    print("[EasyOCR] Default reader GPU enabled.", flush=True)
                except Exception as e:
                    print(f"[EasyOCR] Default GPU init failed, falling back to CPU: {e}", file=sys.stderr, flush=True)
                    reader_default = build_reader(False, use_custom=False)
            else:
                reader_default = build_reader(False, use_custom=False)
        except Exception as e:
            print(f"[EasyOCR] Default reader load failed: {e}", file=sys.stderr, flush=True)
            raise

        # Optionally build custom reader.
        if custom:
            try:
                if gpu_preferred:
                    try:
                        reader_custom = build_reader(True, use_custom=True)
                    except Exception as e:
                        print(f"[EasyOCR] Custom GPU init failed, falling back to CPU: {e}", file=sys.stderr, flush=True)
                        reader_custom = build_reader(False, use_custom=True)
                else:
                    reader_custom = build_reader(False, use_custom=True)
            except Exception as e:
                # Don't crash server if custom reader fails; fallback reader will work.
                print(f"[EasyOCR] Custom reader load failed (fallback enabled): {e}", file=sys.stderr, flush=True)
                reader_custom = None

        print("[EasyOCR] Readers loaded.", flush=True)

    return reader_custom, reader_default


def resolve_custom_model() -> Optional[Dict[str, str]]:
    name = os.getenv("VISIONOCR_CUSTOM_MODEL", "").strip()
    if not name:
        return None
    base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "ocr-custom"))
    model_dir = os.getenv("VISIONOCR_CUSTOM_MODEL_DIR", "").strip() or os.path.join(base_dir, "model")
    user_net_dir = os.getenv("VISIONOCR_CUSTOM_USER_NETWORK_DIR", "").strip() or os.path.join(base_dir, "user_network")

    model_path = os.path.join(model_dir, f"{name}.pth")
    yaml_path = os.path.join(user_net_dir, f"{name}.yaml")
    py_path = os.path.join(user_net_dir, f"{name}.py")
    if os.path.exists(model_path) and os.path.exists(yaml_path) and os.path.exists(py_path):
        return {
            "name": name,
            "model_dir": model_dir,
            "user_network_dir": user_net_dir,
        }
    print("[EasyOCR] Custom model not found or incomplete. Expected files:", file=sys.stderr, flush=True)
    print(f"  {model_path}", file=sys.stderr, flush=True)
    print(f"  {yaml_path}", file=sys.stderr, flush=True)
    print(f"  {py_path}", file=sys.stderr, flush=True)
    return None


def decode_base64_image(b64: str) -> np.ndarray:
    if "," in b64:
        b64 = b64.split(",", 1)[1]
    raw = base64.b64decode(b64)
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Cannot decode image")
    return img


def ensure_resolution(img: np.ndarray, min_dim: int = 700, max_dim: int = 2600) -> np.ndarray:
    """Scale image so the short side is at least min_dim and long side at most max_dim."""
    h, w = img.shape[:2]
    short = min(h, w)
    long = max(h, w)

    if short < min_dim:
        scale = min_dim / short
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
        h, w = img.shape[:2]
        long = max(h, w)

    if long > max_dim:
        scale = max_dim / long
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)

    return img


def normalize_lighting(img: np.ndarray) -> np.ndarray:
    """Flatten uneven lighting with background division."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    blur = cv2.GaussianBlur(gray, (0, 0), sigmaX=25, sigmaY=25)
    blur = cv2.max(blur, 1)
    norm = cv2.divide(gray, blur, scale=255)
    return cv2.cvtColor(norm, cv2.COLOR_GRAY2BGR)


def remove_glare(img: np.ndarray) -> np.ndarray:
    """Reduce specular highlights / glare that wash out text."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)

    glare_mask = cv2.bitwise_and(
        cv2.threshold(v, 220, 255, cv2.THRESH_BINARY)[1],
        cv2.threshold(s, 40, 255, cv2.THRESH_BINARY_INV)[1],
    )

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    glare_mask = cv2.dilate(glare_mask, kernel, iterations=2)

    return cv2.inpaint(img, glare_mask, inpaintRadius=5, flags=cv2.INPAINT_TELEA)


def denoise(img: np.ndarray) -> np.ndarray:
    """Remove noise from low-quality video streams."""
    return cv2.fastNlMeansDenoisingColored(
        img, None, h=8, templateWindowSize=7, searchWindowSize=21
    )


def enhance_contrast(img: np.ndarray) -> np.ndarray:
    """CLAHE contrast enhancement on the L channel of LAB color space."""
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l, a, b = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8))
    l = clahe.apply(l)
    lab = cv2.merge([l, a, b])
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


def sharpen(img: np.ndarray) -> np.ndarray:
    """Unsharp mask sharpening for blurry video frames."""
    gaussian = cv2.GaussianBlur(img, (0, 0), sigmaX=2.0)
    return cv2.addWeighted(img, 1.5, gaussian, -0.5, 0)


def adaptive_binarize(gray: np.ndarray) -> np.ndarray:
    """Adaptive binarization for difficult lighting."""
    return cv2.adaptiveThreshold(
        gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15
    )


def deskew(img: np.ndarray) -> np.ndarray:
    """Deskew image by estimating dominant text angle."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    _, bw = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    bw = 255 - bw

    coords = cv2.findNonZero(bw)
    if coords is None or len(coords) < 200:
        return img

    rect = cv2.minAreaRect(coords)
    angle = rect[-1]
    if angle < -45:
        angle = -(90 + angle)
    else:
        angle = -angle

    if abs(angle) < 1.0 or abs(angle) > MAX_DESKEW_ANGLE:
        return img

    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    return cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def preprocess_standard(img: np.ndarray) -> np.ndarray:
    """Standard pipeline: denoise -> glare removal -> contrast -> sharpen -> lighting normalize."""
    img = ensure_resolution(img)
    img = denoise(img)
    img = remove_glare(img)
    img = enhance_contrast(img)
    img = sharpen(img)
    img = normalize_lighting(img)
    img = deskew(img)
    return img


def preprocess_binarized(img: np.ndarray) -> np.ndarray:
    """Binarized pipeline for very low contrast / heavy glare."""
    img = ensure_resolution(img)
    img = remove_glare(img)
    img = enhance_contrast(img)
    img = deskew(img)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    binary = adaptive_binarize(gray)
    return cv2.cvtColor(binary, cv2.COLOR_GRAY2BGR)


def preprocess_grayscale_enhanced(img: np.ndarray) -> np.ndarray:
    """Grayscale with aggressive contrast for washed-out images."""
    img = ensure_resolution(img)
    img = denoise(img)
    img = remove_glare(img)
    img = deskew(img)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=4.0, tileGridSize=(4, 4))
    gray = clahe.apply(gray)
    gray = cv2.GaussianBlur(gray, (0, 0), sigmaX=1.0)
    sharp = cv2.addWeighted(gray, 1.8, cv2.GaussianBlur(gray, (0, 0), 3), -0.8, 0)
    return cv2.cvtColor(sharp, cv2.COLOR_GRAY2BGR)


def find_text_regions(img: np.ndarray) -> List[Tuple[int, int, int, int]]:
    """Find candidate text regions using morphology on horizontal gradients."""
    h, w = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    grad_x = cv2.Sobel(gray, ddepth=cv2.CV_32F, dx=1, dy=0, ksize=3)
    grad_x = cv2.convertScaleAbs(grad_x)
    blur = cv2.GaussianBlur(grad_x, (5, 5), 0)
    _, thresh = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (25, 3))
    morph = cv2.morphologyEx(thresh, cv2.MORPH_CLOSE, kernel, iterations=2)

    contours, _ = cv2.findContours(morph, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    regions: List[Tuple[int, int, int, int]] = []
    max_area = int(h * w * ROI_MAX_AREA_RATIO)

    for c in contours:
        x, y, rw, rh = cv2.boundingRect(c)
        area = rw * rh
        if area < ROI_MIN_AREA or area > max_area:
            continue
        aspect = rw / max(rh, 1)
        if aspect < 1.2:
            continue
        x1 = max(0, x - ROI_PAD)
        y1 = max(0, y - ROI_PAD)
        x2 = min(w, x + rw + ROI_PAD)
        y2 = min(h, y + rh + ROI_PAD)
        regions.append((x1, y1, x2 - x1, y2 - y1))

    regions.sort(key=lambda r: r[2] * r[3], reverse=True)
    return regions[:ROI_MAX_COUNT]


def run_ocr(reader, img_np, low_conf: bool = False):
    """Run OCR on image, returns list (bbox_points, text, conf)."""
    results = reader.readtext(
        img_np,
        detail=1,
        paragraph=False,
        min_size=3,  # ПОНИЗИЛИ с 5
        # Намного ослабили пороги для лучшего распознавания
        text_threshold=0.1 if low_conf else 0.15,
        low_text=0.05 if low_conf else 0.08,
        link_threshold=0.1,
        mag_ratio=1.5,
        width_ths=0.5,
        decoder="beamsearch",
        beamWidth=10,
        batch_size=4,
        contrast_ths=0.01,
        adjust_contrast=0.5,
        rotation_info=ROTATION_INFO,
    )
    return results if results else []


def run_ocr_regions(reader, img_np, regions: List[Tuple[int, int, int, int]], low_conf: bool = False):
    results = []
    for x, y, w, h in regions:
        roi = img_np[y:y + h, x:x + w]
        if roi.size == 0:
            continue
        roi_results = run_ocr(reader, roi, low_conf=low_conf)
        for bbox_points, text, conf in roi_results:
            adjusted = [[p[0] + x, p[1] + y] for p in bbox_points]
            results.append((adjusted, text, conf))
    return results


def clean_text(text: str) -> str:
    text = text.strip()
    text = re.sub(r"\s+", " ", text)
    return text


def strip_edge_punct(text: str) -> str:
    return re.sub(r"^[^\w]+|[^\w]+$", "", text, flags=re.UNICODE)


def text_quality(text: str) -> dict:
    nonspace = [c for c in text if not c.isspace()]
    total = len(nonspace)
    if total == 0:
        return {"alnum_ratio": 0.0, "alnum_count": 0}
    alnum_count = sum(1 for c in nonspace if c.isalnum())
    return {
        "alnum_ratio": alnum_count / total,
        "alnum_count": alnum_count,
    }


def is_reasonable_text(text: str, conf: float) -> bool:
    if not text:
        return False
    q = text_quality(text)
    
    # Более мягкая фильтрация для лучшего распознавания
    # Если есть хотя бы 2 символа и минимальная уверенность - принимаем
    if len(text) >= 2 and conf >= 0.15:
        return True
    
    # Если текст один символ но alphanumeric - принимаем с хорошей уверенностью
    if len(text) >= 1 and q["alnum_count"] >= 1 and conf >= 0.25:
        return True
    
    # Если хороший alphanumeric ratio - принимаем
    if q["alnum_ratio"] >= 0.4 and conf >= 0.2:
        return True
        
    return False


def is_reasonable_text_relaxed(text: str, conf: float) -> bool:
    """Relaxed filter used only if strict pass returns nothing."""
    if not text:
        return False
    q = text_quality(text)
    if q["alnum_count"] == 0:
        return False
    if len(text) < 2 and conf < 0.3:
        return False
    return True


def is_low_quality_overall(text: str, avg_conf: float) -> bool:
    q = text_quality(text)
    return q["alnum_ratio"] < LOW_QUALITY_ALNUM_RATIO or avg_conf < LOW_QUALITY_CONFIDENCE


def run_ocr_allowlist(reader, img_np, allowlist: str):
    return reader.readtext(
        img_np,
        detail=1,
        paragraph=False,
        min_size=5,
        text_threshold=0.4,
        low_text=0.3,
        link_threshold=0.2,
        mag_ratio=1.5,
        width_ths=0.8,
        decoder="beamsearch",
        beamWidth=10,
        batch_size=4,
        contrast_ths=0.05,
        adjust_contrast=0.7,
        allowlist=allowlist,
        rotation_info=ROTATION_INFO,
    )


def merge_results(*result_lists, strict: bool = True):
    """Merge OCR results from multiple preprocessing passes, keeping the highest-confidence
    detection for each text region."""
    best = {}

    for results in result_lists:
        for bbox_points, text, conf in results:
            cleaned = strip_edge_punct(clean_text(text))
            if not cleaned:
                continue
            if strict:
                if not is_reasonable_text(cleaned, float(conf)):
                    continue
            else:
                if not is_reasonable_text_relaxed(cleaned, float(conf)):
                    continue

            xs = [float(p[0]) for p in bbox_points]
            ys = [float(p[1]) for p in bbox_points]

            word = {
                "text": cleaned,
                "confidence": round(float(conf), 4),
                "bbox": {
                    "xmin": int(min(xs)),
                    "ymin": int(min(ys)),
                    "xmax": int(max(xs)),
                    "ymax": int(max(ys)),
                },
            }

            key = f"{round(min(xs)/20)}_{round(min(ys)/20)}"
            existing = best.get(key)
            if existing is None or word["confidence"] > existing["confidence"]:
                best[key] = word

    return sorted(best.values(), key=lambda w: (w["bbox"]["ymin"], w["bbox"]["xmin"]))


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "engine": "easyocr"})


@app.route("/ocr", methods=["POST"])
def ocr():
    try:
        print(f"[OCR] Request received", flush=True)
        data = request.get_json(force=True) or {}
        image_b64 = data.get("image", "")
        print(f"[OCR] Image size: {len(image_b64)} bytes", flush=True)

        img_np = decode_base64_image(image_b64)
        orig_h, orig_w = img_np.shape[:2]
        print(f"[OCR] Image decoded: {orig_w}x{orig_h}", flush=True)

        r_custom, r_default = get_readers()
        r = r_custom if r_custom is not None else r_default
        debug_reader = "custom" if r_custom is not None else "default"

        if OCR_FAST_MODE:
            print("[OCR] VISIONOCR_FAST=1 — только standard-пайплайн (binary/grayscale пропущены)", flush=True)

        try:
            print(f"[OCR] Processing standard pipeline...", flush=True)
            img_standard = preprocess_standard(img_np.copy())
            regions_standard = find_text_regions(img_standard)
            results_standard = run_ocr(r, img_standard)
            results_standard += run_ocr_regions(r, img_standard, regions_standard)
            print(f"[OCR] Standard: {len(results_standard)} detections", flush=True)
        except Exception as e:
            import traceback
            print(f"[ERROR] Standard pipeline error: {e}", file=sys.stderr, flush=True)
            print(traceback.format_exc(), file=sys.stderr, flush=True)
            results_standard = []

        results_binary = []
        results_gray = []
        img_binary = None
        img_gray = None
        if not OCR_FAST_MODE:
            try:
                print(f"[OCR] Processing binary pipeline...", flush=True)
                img_binary = preprocess_binarized(img_np.copy())
                regions_binary = find_text_regions(img_binary)
                results_binary = run_ocr(r, img_binary, low_conf=True)
                results_binary += run_ocr_regions(r, img_binary, regions_binary, low_conf=True)
                print(f"[OCR] Binary: {len(results_binary)} detections", flush=True)
            except Exception as e:
                import traceback
                print(f"[ERROR] Binary pipeline error: {e}", file=sys.stderr, flush=True)
                print(traceback.format_exc(), file=sys.stderr, flush=True)
                results_binary = []

            try:
                print(f"[OCR] Processing grayscale pipeline...", flush=True)
                img_gray = preprocess_grayscale_enhanced(img_np.copy())
                regions_gray = find_text_regions(img_gray)
                results_gray = run_ocr(r, img_gray)
                results_gray += run_ocr_regions(r, img_gray, regions_gray)
                print(f"[OCR] Grayscale: {len(results_gray)} detections", flush=True)
            except Exception as e:
                import traceback
                print(f"[ERROR] Grayscale pipeline error: {e}", file=sys.stderr, flush=True)
                print(traceback.format_exc(), file=sys.stderr, flush=True)
                results_gray = []

        words = merge_results(results_standard, results_binary, results_gray, strict=True)
        if not words:
            # Fallback: relaxed merge to avoid "no text" failures.
            # Collect raw detections (as returned by EasyOCR) so we can return
            # characters "as-is" if desired. This preserves original symbol
            # shapes (e.g. 'I' vs '1') and avoids aggressive post-filtering.
            combined_results = []
            combined_results.extend(results_standard or [])
            combined_results.extend(results_binary or [])
            combined_results.extend(results_gray or [])

            raw_texts = [t.strip() for (_, t, _) in combined_results if t and t.strip()]
            raw_full_text = " ".join(raw_texts)
            raw_avg_conf = (sum([float(c) for (_, _, c) in combined_results]) / len(combined_results)) if combined_results else 0

            words = merge_results(results_standard, results_binary, results_gray, strict=True)
            if not words:
                # Fallback: relaxed merge to avoid "no text" failures.
                words = merge_results(results_standard, results_binary, results_gray, strict=False)
            if not words and not raw_full_text:
                print(f"[OCR] No text detected", flush=True)
                return jsonify({"text": "", "confidence": 0, "words": [], "debug_reader": debug_reader, "width": orig_w, "height": orig_h})

            # Processed (merged) text and confidence
            full_text = " ".join(w["text"] for w in words) if words else ""
            avg_conf = (sum(w["confidence"] for w in words) / len(words)) if words else 0

            if is_low_quality_overall(full_text or raw_full_text, avg_conf if words else raw_avg_conf):
                try:
                    # Choose best available preprocessed image for allowlist fallback.
                    # Some pipelines may fail, so we must not assume variables exist.
                    if 'img_gray' in locals():
                        fallback_img = img_gray
                    elif 'img_standard' in locals():
                        fallback_img = img_standard
                    elif 'img_binary' in locals():
                        fallback_img = img_binary
                    else:
                        fallback_img = img_np

                    fallback_latin = merge_results(run_ocr_allowlist(r, fallback_img, LATIN_ALLOWLIST), strict=False)
                    fallback_cyr = merge_results(run_ocr_allowlist(r, fallback_img, CYRILLIC_ALLOWLIST), strict=False)
                    candidates = [words, fallback_latin, fallback_cyr]

                    def score(ws):
                        if not ws:
                            return 0.0
                        t = " ".join(w["text"] for w in ws)
                        q = text_quality(t)
                        c = sum(w["confidence"] for w in ws) / len(ws)
                        return c * 0.7 + q["alnum_ratio"] * 0.3

                    best_words = max(candidates, key=score)
                    if best_words and best_words is not words:
                        words = best_words
                        full_text = " ".join(w["text"] for w in words)
                        avg_conf = sum(w["confidence"] for w in words) / len(words)
                except Exception as e:
                    import traceback
                    print(f"[WARNING] Fallback OCR error: {e}", file=sys.stderr, flush=True)
                    print(traceback.format_exc(), file=sys.stderr, flush=True)

        else:
            combined_ok = []
            combined_ok.extend(results_standard or [])
            combined_ok.extend(results_binary or [])
            combined_ok.extend(results_gray or [])
            raw_texts_ok = [t.strip() for (_, t, _) in combined_ok if t and t.strip()]
            raw_full_text = " ".join(raw_texts_ok)
            raw_avg_conf = (
                (sum([float(c) for (_, _, c) in combined_ok]) / len(combined_ok)) if combined_ok else 0
            )
            full_text = " ".join(w["text"] for w in words)
            avg_conf = sum(w["confidence"] for w in words) / len(words)

        # If custom reader produces empty result, retry with default reader
        # using a simplified pass on the original image.
        if (not words) and r_default is not None and r is not r_default:
            try:
                print("[OCR] Retrying with default reader...", flush=True)
                debug_reader = "default_fallback"
                # Important: skip our ROI/preprocess pipeline here.
                # Custom/ROI preprocessing can heavily distort simple inputs and
                # make default reader return noisy outputs.
                results_fb = r_default.readtext(img_np, detail=1, paragraph=False)
                words_fb = merge_results(results_fb, strict=True)
                if not words_fb:
                    words_fb = merge_results(results_fb, strict=False)
                if words_fb:
                    words = words_fb
                    full_text = " ".join(w["text"] for w in words) if words else ""
                    avg_conf = (sum(w["confidence"] for w in words) / len(words)) if words else 0
            except Exception as e:
                import traceback
                print(f"[WARNING] Default-reader fallback failed: {e}", file=sys.stderr, flush=True)
                print(traceback.format_exc(), file=sys.stderr, flush=True)

        print(f"[OCR] Returning {len(words)} words", flush=True)
        # Prefer raw detected text (characters as seen by the recognizer)
        # to avoid over-normalization. If raw text is empty, fall back to
        # processed merged text.
        # If we successfully merged words, use merged output; raw output can be
        # extremely noisy (e.g. repeated 'i') and causes confidence to appear as 0%.
        preferred_text = full_text if words else raw_full_text
        preferred_conf = avg_conf if words else raw_avg_conf

        return jsonify(
            {
                "text": preferred_text,
                "confidence": round(preferred_conf, 4),
                "words": words,
                "debug_reader": debug_reader,
                "raw_text": raw_full_text,
                "raw_confidence": round(raw_avg_conf, 4),
                "width": orig_w,
                "height": orig_h,
            }
        )
    except Exception as e:
        import traceback
        print(f"[ERROR] Fatal error in /ocr endpoint: {e}", file=sys.stderr, flush=True)
        print(traceback.format_exc(), file=sys.stderr, flush=True)
        return jsonify({"error": str(e), "traceback": traceback.format_exc()}), 500


if __name__ == "__main__":
    print("[EasyOCR] Pre-loading model...", flush=True)
    if OCR_FAST_MODE:
        print("[EasyOCR] VISIONOCR_FAST=1 — только standard-пайплайн", flush=True)
    get_readers()
    print("[EasyOCR] Server starting on port 5555...", flush=True)
    app.run(host="127.0.0.1", port=5555, debug=False)
