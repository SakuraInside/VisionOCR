import React, { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react';
import { CameraSource, AppSettings, RecognitionResult, BoundingBox, OcrResponse } from '../types';
import { databaseService, DatabaseStatus } from '../services/databaseService';

type AutoScanCaptureCallback = (() => void) | null;

const DEFAULT_SETTINGS: AppSettings = {
  cameraType: CameraSource.USB,
  selectedDeviceId: '',
  ipCameraUrl: 'http://192.168.1.50:8080/video',
  phoneCameraAddress: '192.168.0.107:8080',
  dbEndpoint: 'postgresql://admin:password@localhost:5432/vision_db',
  autoScanInterval: 5,
  autoScanEnabled: false,
  smtpHost: '',
  smtpPort: 587,
  smtpSecure: false,
  smtpUser: '',
  smtpPassword: '',
  smtpFrom: '',
};

interface AppContextType {
  // State
  activeTab: 'dashboard' | 'history' | 'settings' | 'logs';
  settings: AppSettings;
  history: RecognitionResult[];
  isProcessing: boolean;
  lastResult: RecognitionResult | null;
  selectedSnapshot: RecognitionResult | null;
  availableDevices: MediaDeviceInfo[];
  databaseStatus: DatabaseStatus;
  ocrFeedback: string | null;
  ocrServerAvailable: boolean | null;

  // Actions
  setActiveTab: (tab: 'dashboard' | 'history' | 'settings' | 'logs') => void;
  setSettings: (settings: AppSettings) => void;
  setHistory: (history: RecognitionResult[]) => void;
  setIsProcessing: (processing: boolean) => void;
  setLastResult: (result: RecognitionResult | null) => void;
  setSelectedSnapshot: (snapshot: RecognitionResult | null) => void;
  setAvailableDevices: (devices: MediaDeviceInfo[]) => void;
  setDatabaseStatus: (status: DatabaseStatus) => void;

  // Functions
  handleCapture: (base64Image: string) => Promise<void>;
  setCaptureError: (msg: string) => void;
  refreshOcrStatus: () => Promise<void>;
  handleExportSql: () => void;
  refreshDevices: () => Promise<void>;
  getBoxStyle: (box?: BoundingBox) => React.CSSProperties | null;
  testDatabaseConnection: () => Promise<void>;
  loadHistoryFromDatabase: () => Promise<void>;
  saveResultToDatabase: (result: RecognitionResult) => Promise<boolean>;
  deleteResultFromDatabase: (id: string) => Promise<boolean>;
  registerAutoScanCapture: (cb: AutoScanCaptureCallback) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
};

interface AppProviderProps {
  children: ReactNode;
}

export const AppProvider: React.FC<AppProviderProps> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'history' | 'settings' | 'logs'>('dashboard');
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('ocr_settings');
    return saved ? JSON.parse(saved) : DEFAULT_SETTINGS;
  });
  const [history, setHistory] = useState<RecognitionResult[]>(() => {
    const saved = localStorage.getItem('ocr_history');
    return saved ? JSON.parse(saved) : [];
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastResult, setLastResult] = useState<RecognitionResult | null>(null);
  const [selectedSnapshot, setSelectedSnapshot] = useState<RecognitionResult | null>(null);
  const [availableDevices, setAvailableDevices] = useState<MediaDeviceInfo[]>([]);
  const [databaseStatus, setDatabaseStatus] = useState<DatabaseStatus>({ connected: false });
  const [ocrFeedback, setOcrFeedback] = useState<string | null>(null);
  const [ocrServerAvailable, setOcrServerAvailable] = useState<boolean | null>(null);

  const autoScanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoScanCaptureRef = useRef<AutoScanCaptureCallback>(null);

  useEffect(() => {
    localStorage.setItem('ocr_settings', JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const { checkOcrServer } = await import('../services/ocrService');
      const ok = await checkOcrServer();
      if (!cancelled) setOcrServerAvailable(ok);
    };
    // Первая проверка через 5 сек (OCR серверу нужно время на запуск)
    const t1 = setTimeout(check, 5000);
    // Повторные проверки в первые 30 сек
    const t2 = setTimeout(check, 12000);
    const t3 = setTimeout(check, 25000);
    const t = setInterval(check, 15000);
    return () => {
      cancelled = true;
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    databaseService.configure(settings.dbEndpoint);
    if (!settings.dbEndpoint) {
      setDatabaseStatus({ connected: false, error: 'Введите строку подключения' });
      return;
    }
    const check = async (retry = 0) => {
      const status = await databaseService.testConnection();
      setDatabaseStatus(status);
      if (!status.connected && retry < 2 && status.error?.includes('API недоступен')) {
        setTimeout(() => check(retry + 1), 2500);
      }
    };
    check();
  }, [settings.dbEndpoint]);

  useEffect(() => {
    localStorage.setItem('ocr_history', JSON.stringify(history));
  }, [history]);

  // Fetch available cameras
  const refreshDevices = useCallback(async () => {
    try {
      await navigator.mediaDevices.getUserMedia({ video: true });
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices.filter(d => d.kind === 'videoinput');
      setAvailableDevices(videoDevices);
    } catch (err) {
      console.error("Error enumerating devices:", err);
    }
  }, []);

  useEffect(() => {
    refreshDevices();
  }, [refreshDevices]);

  const registerAutoScanCapture = useCallback((cb: AutoScanCaptureCallback) => {
    autoScanCaptureRef.current = cb;
  }, []);

  useEffect(() => {
    if (settings.autoScanEnabled && !isProcessing && activeTab === 'dashboard') {
      autoScanTimer.current = setTimeout(() => {
        if (autoScanCaptureRef.current) {
          autoScanCaptureRef.current();
        }
      }, settings.autoScanInterval * 1000);
    }
    return () => {
      if (autoScanTimer.current) clearTimeout(autoScanTimer.current);
    };
  }, [settings.autoScanEnabled, isProcessing, settings.autoScanInterval, activeTab, lastResult]);

  const handleCapture = async (base64Image: string) => {
    setOcrFeedback(null);
    setIsProcessing(true);
    const id = crypto.randomUUID();
    const timestamp = new Date().toLocaleString();
    let newEntry: RecognitionResult | null = null;

    try {
      const { performRecognition } = await import('../services/ocrService');
      const result = await performRecognition(base64Image);

      if (result && result.text && result.text.trim()) {
        newEntry = {
          id,
          timestamp,
          detectedText: result.text.trim(),
          objectDescription: 'Text detected via EasyOCR',
          confidence: result.confidence,
          imageUrl: base64Image,
          box: result.words.length > 0 ? result.words[0].bbox : undefined,
          imageWidth: result.width,
          imageHeight: result.height,
        };
        setLastResult(newEntry);
      } else if (result === null) {
        newEntry = {
          id,
          timestamp,
          detectedText: '—',
          objectDescription: 'OCR error — сервер недоступен. Запустите: cd ocr-server && python ocr_server.py',
          confidence: 0,
          imageUrl: base64Image,
          box: undefined,
          imageWidth: 0,
          imageHeight: 0,
        };
        setLastResult(null);
        setOcrFeedback('Ошибка OCR. Убедитесь, что Python и EasyOCR установлены.');
        setTimeout(() => setOcrFeedback(null), 5000);
      } else {
        newEntry = {
          id,
          timestamp,
          detectedText: '—',
          objectDescription: 'Текст не обнаружен',
          confidence: 0,
          imageUrl: base64Image,
          box: undefined,
          imageWidth: result?.width || 0,
          imageHeight: result?.height || 0,
        };
        setLastResult(null);
        setOcrFeedback('Текст не обнаружен');
        setTimeout(() => setOcrFeedback(null), 3000);
      }

      if (newEntry) {
        setHistory(prev => [newEntry!, ...prev].slice(0, 100));
        await saveResultToDatabase(newEntry);
      }

      if (newEntry && !settings.autoScanEnabled && newEntry.detectedText !== '—') {
        setTimeout(() => setLastResult(prev => prev?.id === newEntry!.id ? null : prev), 3000);
      }
    } catch (error) {
      console.error("OCR recognition failed:", error);
      newEntry = {
        id,
        timestamp,
        detectedText: '—',
        objectDescription: 'Ошибка распознавания',
        confidence: 0,
        imageUrl: base64Image,
        box: undefined,
        imageWidth: 0,
        imageHeight: 0,
      };
      setHistory(prev => [newEntry!, ...prev].slice(0, 100));
      setLastResult(null);
      setOcrFeedback('Ошибка распознавания');
      setTimeout(() => setOcrFeedback(null), 4000);
      await saveResultToDatabase(newEntry);
    }
    setIsProcessing(false);
  };

  const handleExportSql = async () => {
    try {
      let sql: string;

      if (databaseStatus.connected) {
        // Export from database
        sql = await databaseService.exportToSQL();
      } else {
        // Fallback to local data
        if (history.length === 0) {
          alert("No data to export");
          return;
        }

        sql = `-- VisionOCR Hub Database Export\n`;
        sql += `-- Generated on: ${new Date().toISOString()}\n\n`;
        sql += `CREATE TABLE IF NOT EXISTS ocr_results (\n`;
        sql += `    id UUID PRIMARY KEY,\n`;
        sql += `    timestamp TEXT,\n`;
        sql += `    detected_text TEXT,\n`;
        sql += `    object_description TEXT,\n`;
        sql += `    confidence DOUBLE PRECISION,\n`;
        sql += `    image_url TEXT,\n`;
        sql += `    bounding_box JSONB\n`;
        sql += `);\n\n`;

        history.forEach(item => {
          const escapedText = item.detectedText.replace(/'/g, "''");
          const escapedDesc = item.objectDescription.replace(/'/g, "''");
          const escapedImageUrl = item.imageUrl.replace(/'/g, "''");
          const boundingBoxJson = item.box ? `'${JSON.stringify(item.box)}'` : 'NULL';

          sql += `INSERT INTO ocr_results (id, timestamp, detected_text, object_description, confidence, image_url, bounding_box) VALUES (\n`;
          sql += `    '${item.id}',\n`;
          sql += `    '${item.timestamp}',\n`;
          sql += `    '${escapedText}',\n`;
          sql += `    '${escapedDesc}',\n`;
          sql += `    ${item.confidence},\n`;
          sql += `    '${escapedImageUrl}',\n`;
          sql += `    ${boundingBoxJson}\n`;
          sql += `);\n`;
        });
      }

      const blob = new Blob([sql], { type: 'text/sql' });
      const url = URL.createObjectURL(blob);
      const dl = document.createElement('a');
      dl.href = url;
      dl.download = `vision_vault_dump_${new Date().getTime()}.sql`;
      document.body.appendChild(dl);
      dl.click();
      document.body.removeChild(dl);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Export failed:', error);
      alert('Export failed. Check console for details.');
    }
  };

  const getBoxStyle = (box?: BoundingBox, imgW?: number, imgH?: number) => {
    if (!box) return null;
    if (imgW && imgH && imgW > 0 && imgH > 0) {
      return {
        left: `${(box.xmin / imgW) * 100}%`,
        top: `${(box.ymin / imgH) * 100}%`,
        width: `${((box.xmax - box.xmin) / imgW) * 100}%`,
        height: `${((box.ymax - box.ymin) / imgH) * 100}%`,
      };
    }
    return {
      left: `${(box.xmin / 640) * 100}%`,
      top: `${(box.ymin / 480) * 100}%`,
      width: `${((box.xmax - box.xmin) / 640) * 100}%`,
      height: `${((box.ymax - box.ymin) / 480) * 100}%`,
    };
  };

  const testDatabaseConnection = useCallback(async () => {
    databaseService.configure(settings.dbEndpoint);
    setDatabaseStatus({ connected: false, error: undefined });
    const status = await databaseService.testConnection();
    setDatabaseStatus(status);
  }, [settings.dbEndpoint]);

  const loadHistoryFromDatabase = useCallback(async () => {
    if (databaseStatus.connected) {
      const results = await databaseService.getRecognitionResults();
      if (results.length > 0) {
        setHistory(results);
      }
    }
  }, [databaseStatus.connected]);

  const setCaptureError = useCallback((msg: string) => {
    setOcrFeedback(msg);
    setTimeout(() => setOcrFeedback(null), 5000);
  }, []);

  const refreshOcrStatus = useCallback(async () => {
    const { checkOcrServer } = await import('../services/ocrService');
    setOcrServerAvailable(await checkOcrServer());
  }, []);

  const saveResultToDatabase = useCallback(async (result: RecognitionResult): Promise<boolean> => {
    if (databaseStatus.connected) {
      return await databaseService.saveRecognitionResult(result);
    }
    return false;
  }, [databaseStatus.connected]);

  const deleteResultFromDatabase = useCallback(async (id: string): Promise<boolean> => {
    if (databaseStatus.connected) {
      return await databaseService.deleteRecognitionResult(id);
    }
    return false;
  }, [databaseStatus.connected]);

  const value: AppContextType = {
    // State
    activeTab,
    settings,
    history,
    isProcessing,
    lastResult,
    selectedSnapshot,
    availableDevices,
    databaseStatus,
    ocrFeedback,
    ocrServerAvailable,

    // Actions
    setActiveTab,
    setSettings,
    setHistory,
    setIsProcessing,
    setLastResult,
    setSelectedSnapshot,
    setAvailableDevices,
    setDatabaseStatus,

    // Functions
    handleCapture,
    setCaptureError,
    refreshOcrStatus,
    handleExportSql,
    refreshDevices,
    getBoxStyle,
    testDatabaseConnection,
    loadHistoryFromDatabase,
    saveResultToDatabase,
    deleteResultFromDatabase,
    registerAutoScanCapture,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
    </AppContext.Provider>
  );
};