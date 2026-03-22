import React, { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react';
import { CameraSource, AppSettings, RecognitionResult, BoundingBox } from '../types';
import { databaseService, DatabaseStatus } from '../services/databaseService';

type AutoScanCaptureCallback = (() => void) | null;

/** Убрать из localStorage старые «снимки»-ошибки с длинными подсказками (раньше они писались в историю). */
function stripNoiseHistory(raw: unknown): RecognitionResult[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((h: RecognitionResult) => {
    if (!h || typeof h.detectedText !== 'string') return false;
    if (h.detectedText !== '—') return true;
    const o = (h.objectDescription || '').toLowerCase();
    if (
      o.includes('нет ответа api') ||
      o.includes('npm run') ||
      o.includes('5555') ||
      o.includes('visionocr_fast') ||
      o.includes('gemini: нет ответа') ||
      o.includes('vite_gemini')
    ) {
      return false;
    }
    return true;
  });
}

const DEFAULT_SETTINGS: AppSettings = {
  cameraType: CameraSource.USB,
  selectedDeviceId: '',
  ipCameraUrl: 'http://192.168.1.50:8080/video',
  phoneCameraAddress: '192.168.0.107:8080',
  dbEndpoint: 'postgresql://admin:password@localhost:5432/vision_db',
  autoScanInterval: 5,
  autoScanEnabled: false,
  ocrEngine: 'local',
  captureFormat: 'jpeg',
  captureQuality: 1,
  trainingMode: false,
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
  handleExportPdf: () => void;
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
    if (!saved) return DEFAULT_SETTINGS;
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) };
    } catch {
      return DEFAULT_SETTINGS;
    }
  });
  const [history, setHistory] = useState<RecognitionResult[]>(() => {
    try {
      const saved = localStorage.getItem('ocr_history');
      if (!saved) return [];
      return stripNoiseHistory(JSON.parse(saved));
    } catch {
      return [];
    }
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
    if (settings.ocrEngine !== 'gemini') return;
    let cancelled = false;
    const check = async () => {
      const [{ fetchOcrHealth }, gem] = await Promise.all([
        import('../services/ocrService'),
        import('../services/geminiOcrService'),
      ]);
      const health = await fetchOcrHealth();
      const serverGemini = health?.status === 'ok' && health.gemini_configured === true;
      const viteOk = gem.geminiApiConfigured();
      if (!cancelled) setOcrServerAvailable(serverGemini || viteOk);
    };
    const startId = window.requestAnimationFrame(() => {
      void check();
    });
    const retryId = window.setTimeout(() => {
      void check();
    }, 8000);
    const t = window.setInterval(() => {
      void check();
    }, 25000);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(startId);
      window.clearTimeout(retryId);
      window.clearInterval(t);
    };
  }, [settings.ocrEngine]);

  useEffect(() => {
    if (settings.ocrEngine !== 'local') return;
    let cancelled = false;
    const check = async () => {
      const { checkOcrServer } = await import('../services/ocrService');
      const ok = await checkOcrServer();
      if (!cancelled) setOcrServerAvailable(ok);
    };
    // После первого кадра — не конкурировать с загрузкой бандла/шрифтов.
    const startId = window.requestAnimationFrame(() => {
      void check();
    });
    const retryId = window.setTimeout(() => {
      void check();
    }, 8000);
    const t = window.setInterval(check, 25000);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(startId);
      window.clearTimeout(retryId);
      window.clearInterval(t);
    };
  }, [settings.ocrEngine]);

  useEffect(() => {
    databaseService.configure(settings.dbEndpoint);
    if (!settings.dbEndpoint) {
      setDatabaseStatus({ connected: false, error: 'Введите строку подключения' });
      return;
    }
    let cancelled = false;
    const check = async (retry = 0) => {
      if (cancelled) return;
      const status = await databaseService.testConnection();
      if (cancelled) return;
      setDatabaseStatus(status);
      if (!status.connected && retry < 2 && status.error?.includes('API недоступен')) {
        window.setTimeout(() => check(retry + 1), 2500);
      }
    };
    let idleHandle: number;
    let usedIdleCb = false;
    if (typeof window.requestIdleCallback === 'function') {
      usedIdleCb = true;
      idleHandle = window.requestIdleCallback(() => check(), { timeout: 2000 });
    } else {
      idleHandle = window.setTimeout(() => check(), 400);
    }
    return () => {
      cancelled = true;
      if (usedIdleCb) window.cancelIdleCallback(idleHandle);
      else window.clearTimeout(idleHandle);
    };
  }, [settings.dbEndpoint]);

  useEffect(() => {
    localStorage.setItem('ocr_history', JSON.stringify(history));
  }, [history]);

  // Do not call getUserMedia here — CameraView opens the stream; a second open on startup triggers MF buffer errors on Windows.
  // Labels stay empty until permission; USB stream then calls refreshDevices again via onUsbStreamReady.
  const refreshDevices = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices.filter(d => d.kind === 'videoinput');
      setAvailableDevices(videoDevices);
    } catch (err) {
      console.error("Error enumerating devices:", err);
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
    const nav = navigator.mediaDevices;
    const onChange = () => { void refreshDevices(); };
    nav.addEventListener('devicechange', onChange);
    return () => nav.removeEventListener('devicechange', onChange);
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
      if (settings.ocrEngine === 'gemini') {
        const { performRecognition } = await import('../services/ocrService');
        const gemMod = await import('../services/geminiOcrService');

        let result = await performRecognition(base64Image, { engine: 'gemini' });
        if (!result?.text?.trim() && gemMod.geminiApiConfigured()) {
          const g = await gemMod.performGeminiRecognition(base64Image);
          if (g?.text?.trim()) {
            result = {
              text: g.text,
              confidence:
                typeof g.confidence === 'number' && !Number.isNaN(g.confidence) ? g.confidence : 0,
              words: g.box
                ? [
                    {
                      text: g.text,
                      confidence:
                        typeof g.confidence === 'number' && !Number.isNaN(g.confidence)
                          ? g.confidence
                          : 0,
                      bbox: {
                        ymin: g.box.ymin,
                        xmin: g.box.xmin,
                        ymax: g.box.ymax,
                        xmax: g.box.xmax,
                        normalizedTo1000: true,
                      },
                    },
                  ]
                : [],
              width: 0,
              height: 0,
              object: g.object,
              engine: 'gemini',
            };
          }
        }

        const ad = result?.text?.toLowerCase().includes('using droidcam.app');

        if (result && result.text && result.text.trim() && !ad) {
          const c =
            typeof result.confidence === 'number' && !Number.isNaN(result.confidence)
              ? result.confidence
              : 0;
          const bb = result.words[0]?.bbox;
          newEntry = {
            id,
            timestamp,
            detectedText: result.text.trim(),
            objectDescription: result.object?.trim() || 'Gemini',
            confidence: c,
            imageUrl: base64Image,
            box: bb?.normalizedTo1000
              ? {
                  ymin: bb.ymin,
                  xmin: bb.xmin,
                  ymax: bb.ymax,
                  xmax: bb.xmax,
                  normalizedTo1000: true,
                }
              : bb
                ? {
                    ymin: bb.ymin,
                    xmin: bb.xmin,
                    ymax: bb.ymax,
                    xmax: bb.xmax,
                  }
                : undefined,
            imageWidth: result.width ?? 0,
            imageHeight: result.height ?? 0,
          };
          setLastResult(newEntry);
          setHistory((prev) => [newEntry!, ...prev].slice(0, 100));
          await saveResultToDatabase(newEntry);
          if (!settings.autoScanEnabled) {
            setTimeout(() => setLastResult((prev) => (prev?.id === newEntry!.id ? null : prev)), 3000);
          }
        } else {
          setLastResult(null);
          if (result === null) {
            setOcrFeedback(
              gemMod.geminiApiConfigured()
                ? 'Gemini недоступен: проверьте Python :5555 и сеть (ключ в .env не дал ответа).'
                : 'Задайте VISIONOCR_GEMINI_API_KEY для процесса start:ocr или VITE_GEMINI_API_KEY в .env.'
            );
          } else {
            setOcrFeedback(ad ? 'Кадр DroidCam пропущен' : 'Текста на кадре нет');
          }
          setTimeout(() => setOcrFeedback(null), 5000);
        }
        setIsProcessing(false);
        return;
      }

      const { performRecognition } = await import('../services/ocrService');
      const result = await performRecognition(base64Image);

      if (result && result.text && result.text.trim()) {
        newEntry = {
          id,
          timestamp,
          detectedText: result.text.trim(),
          objectDescription: result.object?.trim() || 'EasyOCR',
          confidence: result.confidence,
          imageUrl: base64Image,
          box: result.words.length > 0 ? result.words[0].bbox : undefined,
          imageWidth: result.width,
          imageHeight: result.height,
        };
        setLastResult(newEntry);
        setHistory((prev) => [newEntry!, ...prev].slice(0, 100));
        await saveResultToDatabase(newEntry);

        if (settings.trainingMode && newEntry.confidence >= 0.5) {
          try {
            const { datasetService } = await import('../services/datasetService');
            datasetService.autoAdd({
              imageUrl: newEntry.imageUrl,
              detectedText: newEntry.detectedText,
              confidence: newEntry.confidence,
              box: newEntry.box,
              imageWidth: newEntry.imageWidth,
              imageHeight: newEntry.imageHeight
            }).catch(() => {});
          } catch {}
        }
        if (!settings.autoScanEnabled) {
          setTimeout(() => setLastResult((prev) => (prev?.id === newEntry!.id ? null : prev)), 3000);
        }
      } else {
        setLastResult(null);
        if (result === null) {
          setOcrFeedback('OCR не отвечает. Запустите API (3001) и Python (5555).');
        } else {
          setOcrFeedback('Текста на кадре нет');
        }
        setTimeout(() => setOcrFeedback(null), 5000);
      }
    } catch (error) {
      console.error("OCR recognition failed:", error);
      setLastResult(null);
      setOcrFeedback('Сбой распознавания');
      setTimeout(() => setOcrFeedback(null), 5000);
    }
    setIsProcessing(false);
  };

  const handleExportPdf = async () => {
    try {
      if (history.length === 0) {
        alert("No data to export");
        return;
      }

      const { jsPDF } = await import('jspdf');

      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 12;
      const contentWidth = pageWidth - margin * 2;
      const imageBox = 55;
      const rowGap = 6;

      const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
      });

      const imageToDataUrl = (img: HTMLImageElement, maxW: number, maxH: number) => {
        const scale = Math.min(maxW / img.width, maxH / img.height, 1);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0, w, h);
        return canvas.toDataURL('image/jpeg', 0.85);
      };

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('VisionOCR Recognition Log', margin, 18);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(`Generated: ${new Date().toLocaleString()}`, margin, 24);
      doc.setDrawColor(60, 60, 60);
      doc.line(margin, 27, pageWidth - margin, 27);

      let y = 32;

      for (const item of history) {
        const blockHeight = imageBox + rowGap;
        if (y + blockHeight > pageHeight - margin) {
          doc.addPage();
          y = margin;
        }

        let dataUrl: string | null = null;
        try {
          if (item.imageUrl?.startsWith('data:image/')) {
            const img = await loadImage(item.imageUrl);
            dataUrl = imageToDataUrl(img, 420, 420);
          }
        } catch {}

        if (dataUrl) {
          const imgX = margin;
          const imgY = y;
          doc.addImage(dataUrl, 'JPEG', imgX, imgY, imageBox, imageBox);
          doc.setDrawColor(90, 90, 90);
          doc.rect(imgX, imgY, imageBox, imageBox);
        } else {
          doc.setDrawColor(90, 90, 90);
          doc.rect(margin, y, imageBox, imageBox);
          doc.setFontSize(9);
          doc.text('No image', margin + 6, y + 12);
        }

        const textX = margin + imageBox + 6;
        const textWidth = contentWidth - imageBox - 6;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        const title = item.detectedText || '—';
        doc.text(doc.splitTextToSize(title, textWidth), textX, y + 6);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const lines = [
          `Description: ${item.objectDescription || '—'}`,
          `Confidence: ${(item.confidence * 100).toFixed(1)}%`,
          `Timestamp: ${item.timestamp}`,
        ];
        const wrapped = doc.splitTextToSize(lines.join('\n'), textWidth);
        doc.text(wrapped, textX, y + 18);

        y += blockHeight;
      }

      doc.save(`visionocr_log_${Date.now()}.pdf`);
    } catch (error) {
      console.error('Export failed:', error);
      alert('Export failed. Check console for details.');
    }
  };

  const getBoxStyle = (box?: BoundingBox, imgW?: number, imgH?: number) => {
    if (!box) return null;
    if (box.normalizedTo1000) {
      return {
        top: `${box.ymin / 10}%`,
        left: `${box.xmin / 10}%`,
        width: `${(box.xmax - box.xmin) / 10}%`,
        height: `${(box.ymax - box.ymin) / 10}%`,
      };
    }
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
    if (settings.ocrEngine === 'gemini') {
      const [{ fetchOcrHealth }, { geminiApiConfigured }] = await Promise.all([
        import('../services/ocrService'),
        import('../services/geminiOcrService'),
      ]);
      const health = await fetchOcrHealth();
      const serverGemini = health?.status === 'ok' && health.gemini_configured === true;
      setOcrServerAvailable(serverGemini || geminiApiConfigured());
      return;
    }
    const { checkOcrServer } = await import('../services/ocrService');
    setOcrServerAvailable(await checkOcrServer());
  }, [settings.ocrEngine]);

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
    handleExportPdf,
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
