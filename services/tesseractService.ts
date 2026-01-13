import { createWorker, Worker, PSM } from 'tesseract.js';
import { TesseractOcrResponse, TesseractWord, BoundingBox } from '../types';

let worker: Worker | null = null;

const initializeWorker = async (): Promise<Worker> => {
  if (!worker) {
    worker = await createWorker('eng');
    await worker.setParameters({
      tessedit_pageseg_mode: 6 as any, // Uniform block of text
      tessedit_ocr_engine_mode: 2, // Use LSTM OCR engine
    });
  }
  return worker;
};

const convertToBoundingBox = (bbox: { x0: number; y0: number; x1: number; y1: number }): BoundingBox => {
  return {
    xmin: bbox.x0,
    ymin: bbox.y0,
    xmax: bbox.x1,
    ymax: bbox.y1,
  };
};

export const performRecognition = async (base64Image: string): Promise<TesseractOcrResponse | null> => {
  try {
    const workerInstance = await initializeWorker();

    // Convert base64 to blob for Tesseract
    const response = await fetch(base64Image);
    const blob = await response.blob();

    const result = await workerInstance.recognize(blob);

    if (!result || !result.data) {
      return null;
    }

    const { text, confidence, words } = result.data;

    // Convert Tesseract words to our format
    const processedWords: TesseractWord[] = words.map(word => ({
      text: word.text,
      confidence: word.confidence / 100, // Convert to 0-1 range
      bbox: convertToBoundingBox(word.bbox),
    }));

    return {
      text: text.trim(),
      confidence: confidence / 100, // Convert to 0-1 range
      words: processedWords,
    };
  } catch (error) {
    console.error("Tesseract recognition failed:", error);
    return null;
  }
};

export const terminateWorker = async (): Promise<void> => {
  if (worker) {
    await worker.terminate();
    worker = null;
  }
};