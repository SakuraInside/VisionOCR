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
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassword: string;
  smtpFrom: string;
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
}
