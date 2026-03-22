"""
VisionOCR - EasyOCR Server
Deep learning OCR with advanced image preprocessing for
glare removal, low-quality streams, and non-standard fonts.
"""

import base64
import io
import os
import re
import sys
import time
from typing import Optional, Dict

import cv2
import easyocr
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from pydantic import BaseModel

app = FastAPI(title="VisionOCR - EasyOCR Server")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

reader: Optional[easyocr.Reader] = None


def get_reader() -> easyocr.Reader:
    global reader
    if reader is None:
        print("Initializing EasyOCR (ru+en) …")
        gpu_env = os.getenv("VISIONOCR_GPU", "auto").strip().lower()
        gpu_preferred = gpu_env in ("1", "true", "yes", "on", "auto")
        if gpu_env in ("0", "false", "no", "off"):
            gpu_preferred = False

        custom = resolve_custom_model()
        if custom:
            print(f"Using custom recognition model: {custom['name']}")

        def build_reader(use_gpu: bool):
            kwargs = {
                "gpu": use_gpu,
                "model_storage_directory": "./ocr_models",
                "download_enabled": True,
            }
            if custom:
                kwargs.update({
                    "model_storage_directory": custom["model_dir"],
                    "user_network_directory": custom["user_network_dir"],
                    "recog_network": custom["name"],
                })
            return easyocr.Reader(["ru", "en"], **kwargs)

        if gpu_preferred:
            try:
                reader = build_reader(True)
                print("EasyOCR ready (GPU).")
            except Exception as e:
                print(f"GPU init failed, falling back to CPU: {e}")
                reader = build_reader(False)
        else:
            reader = build_reader(False)
        print("EasyOCR ready.")
    return reader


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
    print("Custom model not found or incomplete. Expected files:")
    print(f"  {model_path}")
    print(f"  {yaml_path}")
    print(f"  {py_path}")
    return None


# --------------- Pydantic models ---------------

class OCRRequest(BaseModel):
    image: str
    detail: int = 1


class BoundingBox(BaseModel):
    xmin: float
    ymin: float
    xmax: float
    ymax: float


class OCRWord(BaseModel):
    text: str
    confidence: float
    bbox: BoundingBox


class OCRResponse(BaseModel):
    text: str
    confidence: float
    words: list[OCRWord]
    processing_time_ms: float


# --------------- Image preprocessing ---------------

def decode_base64_image(b64: str) -> np.ndarray:
    if "," in b64:
        b64 = b64.split(",", 1)[1]
    raw = base64.b64decode(b64)
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Cannot decode image")
    return img


def ensure_resolution(img: np.ndarray, min_dim: int = 600, max_dim: int = 2400) -> np.ndarray:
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


def remove_glare(img: np.ndarray) -> np.ndarray:
    """Reduce specular highlights / glare that wash out text."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)

    # Detect bright spots (glare): high value, low saturation
    glare_mask = cv2.bitwise_and(
        cv2.threshold(v, 220, 255, cv2.THRESH_BINARY)[1],
        cv2.threshold(s, 40, 255, cv2.THRESH_BINARY_INV)[1],
    )

    # Dilate to cover glare halo
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    glare_mask = cv2.dilate(glare_mask, kernel, iterations=2)

    # Inpaint glare regions
    result = cv2.inpaint(img, glare_mask, inpaintRadius=5, flags=cv2.INPAINT_TELEA)
    return result


def denoise(img: np.ndarray) -> np.ndarray:
    """Remove noise from low-quality video streams."""
    return cv2.fastNlMeansDenoisingColored(img, None, h=8, hForColoredImage=8,
                                            templateWindowSize=7, searchWindowSize=21)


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


def preprocess_standard(img: np.ndarray) -> np.ndarray:
    """Standard pipeline: denoise → glare removal → contrast → sharpen."""
    img = ensure_resolution(img)
    img = denoise(img)
    img = remove_glare(img)
    img = enhance_contrast(img)
    img = sharpen(img)
    return img


def preprocess_binarized(img: np.ndarray) -> np.ndarray:
    """Binarized pipeline for very low contrast / heavy glare."""
    img = ensure_resolution(img)
    img = remove_glare(img)
    img = enhance_contrast(img)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    binary = adaptive_binarize(gray)
    return cv2.cvtColor(binary, cv2.COLOR_GRAY2BGR)


def preprocess_grayscale_enhanced(img: np.ndarray) -> np.ndarray:
    """Grayscale with aggressive contrast for washed-out images."""
    img = ensure_resolution(img)
    img = denoise(img)
    img = remove_glare(img)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=4.0, tileGridSize=(4, 4))
    gray = clahe.apply(gray)
    gray = cv2.GaussianBlur(gray, (0, 0), sigmaX=1.0)
    sharp = cv2.addWeighted(gray, 1.8, cv2.GaussianBlur(gray, (0, 0), 3), -0.8, 0)
    return cv2.cvtColor(sharp, cv2.COLOR_GRAY2BGR)


# --------------- OCR helpers ---------------

def run_ocr(ocr: easyocr.Reader, img: np.ndarray, *, low_conf: bool = False) -> list:
    """Run EasyOCR with tuned parameters."""
    return ocr.readtext(
        img,
        detail=1,
        paragraph=False,
        min_size=5,
        text_threshold=0.3 if low_conf else 0.4,
        low_text=0.2 if low_conf else 0.3,
        link_threshold=0.2,
        mag_ratio=1.5,
        width_ths=0.8,
        decoder="beamsearch",
        beamWidth=10,
        batch_size=4,
        contrast_ths=0.05,
        adjust_contrast=0.7,
    )


def clean_text(text: str) -> str:
    text = text.strip()
    text = re.sub(r"\s+", " ", text)
    return text


def merge_results(*result_lists) -> list[OCRWord]:
    """Merge OCR results from multiple preprocessing passes, keeping the highest-confidence
    detection for each text region."""
    best: dict[str, OCRWord] = {}

    for results in result_lists:
        for bbox_points, text, conf in results:
            cleaned = clean_text(text)
            if not cleaned or len(cleaned) < 1:
                continue

            xs = [float(p[0]) for p in bbox_points]
            ys = [float(p[1]) for p in bbox_points]

            word = OCRWord(
                text=cleaned,
                confidence=round(float(conf), 4),
                bbox=BoundingBox(xmin=min(xs), ymin=min(ys), xmax=max(xs), ymax=max(ys)),
            )

            # Key by approximate position to avoid exact-match issues
            key = f"{round(min(xs)/20)}_{round(min(ys)/20)}"
            existing = best.get(key)
            if existing is None or word.confidence > existing.confidence:
                best[key] = word

    return sorted(best.values(), key=lambda w: (w.bbox.ymin, w.bbox.xmin))


# --------------- API routes ---------------

@app.on_event("startup")
async def startup_event():
    print("VisionOCR EasyOCR Server starting…")
    try:
        get_reader()
    except Exception as e:
        print(f"Warning: {e}")


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "engine": "EasyOCR",
        "languages": ["ru", "en"],
        "model_loaded": reader is not None,
    }


@app.post("/recognize", response_model=OCRResponse)
async def recognize(request: OCRRequest):
    start_time = time.time()

    try:
        raw_img = decode_base64_image(request.image)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid image: {e}")

    ocr = get_reader()

    # Run OCR on multiple preprocessed versions and merge results
    try:
        img_standard = preprocess_standard(raw_img.copy())
        results_standard = run_ocr(ocr, img_standard)
    except Exception:
        results_standard = []

    try:
        img_binary = preprocess_binarized(raw_img.copy())
        results_binary = run_ocr(ocr, img_binary, low_conf=True)
    except Exception:
        results_binary = []

    try:
        img_gray = preprocess_grayscale_enhanced(raw_img.copy())
        results_gray = run_ocr(ocr, img_gray)
    except Exception:
        results_gray = []

    # Merge best detections from all passes
    words = merge_results(results_standard, results_binary, results_gray)

    if not words:
        return OCRResponse(
            text="",
            confidence=0.0,
            words=[],
            processing_time_ms=round((time.time() - start_time) * 1000, 1),
        )

    full_text = " ".join(w.text for w in words)
    avg_conf = sum(w.confidence for w in words) / len(words)

    return OCRResponse(
        text=full_text,
        confidence=round(avg_conf, 4),
        words=words,
        processing_time_ms=round((time.time() - start_time) * 1000, 1),
    )


if __name__ == "__main__":
    import uvicorn
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5000
    print(f"Starting EasyOCR server on port {port}…")
    uvicorn.run(app, host="0.0.0.0", port=port)
