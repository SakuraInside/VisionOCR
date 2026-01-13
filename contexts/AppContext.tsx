import React, { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react';
import { CameraSource, AppSettings, RecognitionResult, BoundingBox, TesseractOcrResponse } from '../types';
import { databaseService, DatabaseStatus } from '../services/databaseService';

const DEFAULT_SETTINGS: AppSettings = {
  cameraType: CameraSource.USB,
  selectedDeviceId: '',
  ipCameraUrl: 'http://192.168.1.50:8080/video',
  dbEndpoint: 'postgresql://admin:password@localhost:5432/vision_db',
  autoScanInterval: 5,
  autoScanEnabled: false
};

interface AppContextType {
  // State
  activeTab: 'dashboard' | 'history' | 'settings';
  settings: AppSettings;
  history: RecognitionResult[];
  isProcessing: boolean;
  lastResult: RecognitionResult | null;
  selectedSnapshot: RecognitionResult | null;
  availableDevices: MediaDeviceInfo[];
  databaseStatus: DatabaseStatus;

  // Actions
  setActiveTab: (tab: 'dashboard' | 'history' | 'settings') => void;
  setSettings: (settings: AppSettings) => void;
  setHistory: (history: RecognitionResult[]) => void;
  setIsProcessing: (processing: boolean) => void;
  setLastResult: (result: RecognitionResult | null) => void;
  setSelectedSnapshot: (snapshot: RecognitionResult | null) => void;
  setAvailableDevices: (devices: MediaDeviceInfo[]) => void;
  setDatabaseStatus: (status: DatabaseStatus) => void;

  // Functions
  handleCapture: (base64Image: string) => Promise<void>;
  handleExportSql: () => void;
  refreshDevices: () => Promise<void>;
  getBoxStyle: (box?: BoundingBox) => React.CSSProperties | null;
  testDatabaseConnection: () => Promise<void>;
  loadHistoryFromDatabase: () => Promise<void>;
  saveResultToDatabase: (result: RecognitionResult) => Promise<boolean>;
  deleteResultFromDatabase: (id: string) => Promise<boolean>;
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
  const [activeTab, setActiveTab] = useState<'dashboard' | 'history' | 'settings'>('dashboard');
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

  const autoScanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    localStorage.setItem('ocr_settings', JSON.stringify(settings));
  }, [settings]);

  // Configure database when settings change
  useEffect(() => {
    if (settings.dbEndpoint) {
      databaseService.configure({ endpoint: settings.dbEndpoint });
      testDatabaseConnection();
    }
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

  // Auto-scan cycle
  useEffect(() => {
    if (settings.autoScanEnabled && !isProcessing && activeTab === 'dashboard') {
      autoScanTimer.current = setTimeout(() => {
        // This will be handled by CameraView component
      }, settings.autoScanInterval * 1000);
    }
    return () => {
      if (autoScanTimer.current) clearTimeout(autoScanTimer.current);
    };
  }, [settings.autoScanEnabled, isProcessing, settings.autoScanInterval, activeTab]);

  const handleCapture = async (base64Image: string) => {
    setIsProcessing(true);
    try {
      // Import the OCR service dynamically to avoid issues
      const { performRecognition } = await import('../services/tesseractService');
      const result = await performRecognition(base64Image);

      if (result && result.text && result.text.trim()) {
        const newEntry: RecognitionResult = {
          id: crypto.randomUUID(),
          timestamp: new Date().toLocaleString(),
          detectedText: result.text.trim(),
          objectDescription: 'Text detected via Tesseract OCR',
          confidence: result.confidence / 100, // Convert to 0-1 range
          imageUrl: base64Image,
          box: result.words.length > 0 ? result.words[0].bbox : undefined
        };

        setHistory(prev => [newEntry, ...prev].slice(0, 100));
        setLastResult(newEntry);

        // Save to database if connected
        await saveResultToDatabase(newEntry);

        if (!settings.autoScanEnabled) {
          setTimeout(() => setLastResult(prev => prev?.id === newEntry.id ? null : prev), 3000);
        }
      } else {
        setLastResult(null);
      }
    } catch (error) {
      console.error("OCR recognition failed:", error);
      setLastResult(null);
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

  const getBoxStyle = (box?: BoundingBox) => {
    if (!box) return null;
    return {
      top: `${box.ymin / 10}%`,
      left: `${box.xmin / 10}%`,
      width: `${(box.xmax - box.xmin) / 10}%`,
      height: `${(box.ymax - box.ymin) / 10}%`,
    };
  };

  const testDatabaseConnection = useCallback(async () => {
    const status = await databaseService.testConnection();
    setDatabaseStatus(status);
  }, []);

  const loadHistoryFromDatabase = useCallback(async () => {
    if (databaseStatus.connected) {
      const results = await databaseService.getRecognitionResults();
      if (results.length > 0) {
        setHistory(results);
      }
    }
  }, [databaseStatus.connected]);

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
    handleExportSql,
    refreshDevices,
    getBoxStyle,
    testDatabaseConnection,
    loadHistoryFromDatabase,
    saveResultToDatabase,
    deleteResultFromDatabase,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
    </AppContext.Provider>
  );
};