import axios from 'axios';
import { OcrResponse } from '../types';
import { getApiOrigin } from './apiConfig';

const apiOrigin = getApiOrigin();
const OCR_PROXY_URL = `${apiOrigin}/api/ocr-proxy`;
const OCR_HEALTH_URL = `${apiOrigin}/api/ocr-health`;

/** Должно быть ≥ таймаута Node-прокси до Python (по умолчанию 300 с). */
const OCR_CLIENT_TIMEOUT_MS = 320000;

/** Health не ждёт прогрева модели — только «жив ли прокси + Python». Быстрый fail при отключённом OCR. */
const OCR_HEALTH_TIMEOUT_MS = 6000;

let ocrHealthPromise: Promise<boolean> | null = null;

export type OcrRecognitionOptions = {
  /** Режим Gemini на Python-сервере (тот же промпт и схема, что в visionocr-hub). */
  engine?: 'gemini';
};

export const performRecognition = async (
  base64Image: string,
  options?: OcrRecognitionOptions
): Promise<OcrResponse | null> => {
  try {
    const body =
      options?.engine === 'gemini'
        ? { image: base64Image, engine: 'gemini' }
        : { image: base64Image };
    const response = await axios.post(OCR_PROXY_URL, body,
      {
        timeout: OCR_CLIENT_TIMEOUT_MS,
        validateStatus: (s) => s >= 200 && s < 600,
      }
    );

    const data = response.data;

    if (response.status === 504) {
      console.error('OCR proxy timeout (изображение слишком тяжёлое для CPU или OCR не успел). Попробуйте VISIONOCR_FAST=1.');
      return null;
    }
    if (response.status === 502) {
      console.error('OCR upstream error:', data?.error || data?.details || response.statusText);
      return null;
    }

    if (data && typeof data === 'object' && data.error) {
      console.error('OCR server error:', data.error);
      return null;
    }

    return {
      text: data.text || '',
      confidence: data.confidence || 0,
      words: (data.words || []).map((w: any) => ({
        text: w.text,
        confidence: w.confidence,
        bbox: w.bbox,
      })),
      width: data.width,
      height: data.height,
      object: typeof data.object === 'string' ? data.object : undefined,
      engine: typeof data.engine === 'string' ? data.engine : undefined,
    };
  } catch (error: any) {
    const aborted = error?.code === 'ECONNABORTED' || /timeout/i.test(String(error?.message));
    console.error('OCR request failed:', error?.message || error, aborted ? '(timeout)' : '');
    return null;
  }
};

export type OcrHealthPayload = {
  status?: string;
  error?: string;
  gemini_configured?: boolean;
  gemini_sdk?: boolean;
  engine?: string;
};

/** Сырой ответ Python /health (через /api/ocr-health). */
export async function fetchOcrHealth(): Promise<OcrHealthPayload | null> {
  try {
    const res = await axios.get<OcrHealthPayload>(OCR_HEALTH_URL, {
      timeout: OCR_HEALTH_TIMEOUT_MS,
      validateStatus: (s) => s === 200,
    });
    if (res.status !== 200 || res.data?.error) return null;
    return res.data ?? null;
  } catch {
    return null;
  }
}

export const checkOcrServer = async (): Promise<boolean> => {
  if (ocrHealthPromise) return ocrHealthPromise;
  ocrHealthPromise = (async () => {
    try {
      const res = await axios.get(OCR_HEALTH_URL, {
        timeout: OCR_HEALTH_TIMEOUT_MS,
        validateStatus: (s) => s === 200,
      });
      return res.status === 200 && !res.data?.error;
    } catch {
      return false;
    } finally {
      ocrHealthPromise = null;
    }
  })();
  return ocrHealthPromise;
};
