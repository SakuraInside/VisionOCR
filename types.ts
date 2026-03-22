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
  /** Координаты 0–1000 как в ответе Gemini Hub (не пиксели PaddleOCR). */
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
  /** Локальный PaddleOCR через API или облачный режим из visionocr-hub (Gemini). */
  ocrEngine: 'local' | 'gemini';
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

/** Ответ visionocr-hub / Gemini (до приведения к OcrResponse). */
export interface GeminiOcrResponse {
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
  /** Описание объекта из ответа Gemini (как в visionocr-hub). */
  object?: string;
  engine?: string;
}
