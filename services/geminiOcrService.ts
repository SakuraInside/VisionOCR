import { GoogleGenAI, Type } from '@google/genai';
import { GeminiOcrResponse } from '../types';

const DEFAULT_MODEL = 'gemini-3-flash-preview';

function mimeFromDataUrl(dataUrl: string): string {
  const m = /^data:([^;,]+)/.exec(dataUrl);
  return m ? m[1].trim() : 'image/jpeg';
}

function rawBase64(dataUrl: string): string {
  const i = dataUrl.indexOf(',');
  return i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
}

/**
 * Распознавание как в visionocr-hub.zip (Gemini + JSON schema + тот же prompt).
 */
export async function performGeminiRecognition(base64Image: string): Promise<GeminiOcrResponse | null> {
  const apiKey = String(import.meta.env.VITE_GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    console.error('Gemini OCR: задайте VITE_GEMINI_API_KEY в .env');
    return null;
  }

  const model = String(import.meta.env.VITE_GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;

  try {
    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          parts: [
            {
              inlineData: {
                mimeType: mimeFromDataUrl(base64Image),
                data: rawBase64(base64Image),
              },
            },
            {
              text: "Analyze this image. Detect any characters, serial numbers, or text on objects. Return JSON with 'text' (the string found), 'object' (description), 'confidence' (0-1), and 'box' as an object with ymin, xmin, ymax, xmax (integers 0-1000 normalized to the image size) representing the area where text was found. If no text, return empty string for text.",
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            text: { type: Type.STRING },
            object: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
            box: {
              type: Type.OBJECT,
              properties: {
                ymin: { type: Type.INTEGER },
                xmin: { type: Type.INTEGER },
                ymax: { type: Type.INTEGER },
                xmax: { type: Type.INTEGER },
              },
              required: ['ymin', 'xmin', 'ymax', 'xmax'],
            },
          },
          required: ['text', 'object', 'confidence'],
        },
      },
    });

    const raw = response.text;
    const result = JSON.parse(raw || '{}') as GeminiOcrResponse;
    return result;
  } catch (error) {
    console.error('Gemini recognition failed:', error);
    return null;
  }
}

export function geminiApiConfigured(): boolean {
  return !!String(import.meta.env.VITE_GEMINI_API_KEY || '').trim();
}
