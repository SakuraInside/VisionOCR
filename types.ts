
export enum CameraSource {
  USB = 'USB',
  IP = 'IP'
}

export interface BoundingBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface RecognitionResult {
  id: string;
  timestamp: string;
  detectedText: string;
  objectDescription: string;
  confidence: number;
  imageUrl: string;
  box?: BoundingBox;
}

export interface AppSettings {
  cameraType: CameraSource;
  selectedDeviceId: string;
  ipCameraUrl: string;
  dbEndpoint: string;
  autoScanInterval: number; // in seconds, 0 for manual
  autoScanEnabled: boolean;
}

export interface TesseractWord {
  text: string;
  confidence: number;
  bbox: BoundingBox;
}

export interface TesseractOcrResponse {
  text: string;
  confidence: number;
  words: TesseractWord[];
}
