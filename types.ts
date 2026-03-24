export enum CameraSource {
  USB = 'USB',
  IP = 'IP',
  PHONE = 'PHONE'
}

export interface BoundingBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
  /** Координаты 0–1000 как в ответе DeepSeek-VL2 (не пиксели PaddleOCR). */
  normalizedTo1000?: boolean;
}

export interface RecognitionResult {
  id: string;
  timestamp: string;
  detectedText: string;
  objectDescription: string;
  confidence: number;
  imageUrl: string;
  box?: BoundingBox;
  imageWidth?: number;
  imageHeight?: number;
}

export interface AppSettings {
  cameraType: CameraSource;
  selectedDeviceId: string;
  ipCameraUrl: string;
  phoneCameraAddress: string;
  dbEndpoint: string;
  autoScanInterval: number;
  autoScanEnabled: boolean;
  /** Локальный OCR через API или VLM-режим DeepSeek-VL2. */
  ocrEngine: 'local' | 'deepseek';
  captureFormat: 'jpeg' | 'png';
  captureQuality: number;
  trainingMode: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassword: string;
  smtpFrom: string;
}

/** Ответ DeepSeek-VL2 OCR (до приведения к OcrResponse). */
export interface DeepSeekOcrResponse {
  text: string;
  object: string;
  confidence: number;
  box?: BoundingBox;
}

export interface OcrWord {
  text: string;
  confidence: number;
  bbox: BoundingBox;
}

export interface OcrResponse {
  text: string;
  confidence: number;
  words: OcrWord[];
  width?: number;
  height?: number;
  /** Описание объекта из VLM-ответа. */
  object?: string;
  engine?: string;
}
