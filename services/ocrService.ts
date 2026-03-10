import axios from 'axios';
import { OcrResponse } from '../types';

const OCR_SERVER_URL = 'http://127.0.0.1:5555';

export const performRecognition = async (base64Image: string): Promise<OcrResponse | null> => {
  try {
    const response = await axios.post(
      `${OCR_SERVER_URL}/ocr`,
      { image: base64Image },
      { timeout: 30000 }
    );

    const data = response.data;

    if (data.error) {
      console.error('EasyOCR server error:', data.error);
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
    };
  } catch (error: any) {
    console.error('EasyOCR request failed:', error.message);
    return null;
  }
};

export const checkOcrServer = async (): Promise<boolean> => {
  try {
    const res = await axios.get(`${OCR_SERVER_URL}/health`, { timeout: 3000 });
    return res.status === 200;
  } catch {
    return false;
  }
};
