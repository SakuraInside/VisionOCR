import React, { useRef, useEffect, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import { CameraSource, AppSettings, RecognitionResult } from '../types';

interface CameraViewProps {
  settings: AppSettings;
  onCapture: (base64Image: string) => void;
  onCaptureError?: (msg: string) => void;
  isProcessing: boolean;
  activeResult: RecognitionResult | null;
  availableDevices: MediaDeviceInfo[];
}

export interface CameraViewHandle {
  capture: () => void;
}

const CameraView = forwardRef<CameraViewHandle, CameraViewProps>(({ settings, onCapture, onCaptureError, isProcessing, activeResult, availableDevices }, ref) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ipImgRef = useRef<HTMLImageElement>(null);
  const phoneImgRef = useRef<HTMLImageElement>(null);
  const pollingRef = useRef<number | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [streamActive, setStreamActive] = useState(false);
  const [isInitializing, setIsInitializing] = useState(false);

  const stopPolling = useCallback(() => {
    if (pollingRef.current) {
      clearTimeout(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  const stopUsbStream = useCallback(() => {
    if (videoRef.current && videoRef.current.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
      videoRef.current.srcObject = null;
    }
  }, []);

  const startUsbCamera = useCallback(async () => {
    if (isInitializing) return;
    setIsInitializing(true);
    setError(null);
    setStreamActive(false);
    stopUsbStream();

    const deviceConstraint = settings.selectedDeviceId
      ? { deviceId: { exact: settings.selectedDeviceId } }
      : {};

    const constraints = [
      { video: { ...deviceConstraint, width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'environment' }, audio: false },
      { video: { ...deviceConstraint, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
      { video: true, audio: false }
    ];

    let lastErr: any = null;
    let stream: MediaStream | null = null;

    for (const constraint of constraints) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraint);
        if (stream) break;
      } catch (err: any) {
        lastErr = err;
      }
    }

    if (stream && videoRef.current) {
      try {
        videoRef.current.srcObject = stream;
        await new Promise<void>((resolve) => {
          if (videoRef.current) videoRef.current.onloadedmetadata = () => resolve();
        });
        await videoRef.current.play();
        setStreamActive(true);
      } catch {
        setError("Playback failed. Ensure camera hardware is available.");
      }
    } else {
      setError(`Camera Error: ${lastErr?.message || 'Source unreachable'}`);
    }
    setIsInitializing(false);
  }, [isInitializing, settings.selectedDeviceId, stopUsbStream]);

  const startIpCamera = useCallback(() => {
    if (isInitializing) return;
    setIsInitializing(true);
    setError(null);
    setStreamActive(false);
    stopPolling();

    const url = settings.ipCameraUrl?.trim();
    if (!url) {
      setError("IP camera URL not configured.");
      setIsInitializing(false);
      return;
    }

    const imgEl = ipImgRef.current;
    if (!imgEl) {
      setIsInitializing(false);
      return;
    }

    const timeout = window.setTimeout(() => {
      if (!streamActive) {
        setError(`Timeout connecting to ${url}. Ensure the camera is reachable and streaming over HTTP.`);
        setIsInitializing(false);
      }
    }, 10000);

    imgEl.onload = () => {
      clearTimeout(timeout);
      setStreamActive(true);
      setIsInitializing(false);
    };
    imgEl.onerror = () => {
      clearTimeout(timeout);
      setError(`Cannot load stream from ${url}. Ensure the camera is reachable and provides MJPEG/snapshot over HTTP.`);
      setStreamActive(false);
      setIsInitializing(false);
    };

    imgEl.src = url;
  }, [isInitializing, settings.ipCameraUrl, stopPolling]);

  const startPhoneCamera = useCallback(() => {
    if (isInitializing) return;
    setIsInitializing(true);
    setError(null);
    setStreamActive(false);
    stopPolling();

    const addr = settings.phoneCameraAddress?.trim();
    if (!addr) {
      setError("Phone address not configured. Enter IP:Port in Settings.");
      setIsInitializing(false);
      return;
    }

    const snapshotUrl = `http://${addr}/snapshot`;
    let errorCount = 0;
    let connected = false;

    const poll = () => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (phoneImgRef.current) {
          phoneImgRef.current.src = img.src;
          if (!connected) {
            connected = true;
            setStreamActive(true);
            setIsInitializing(false);
          }
          errorCount = 0;
        }
        pollingRef.current = window.setTimeout(poll, 80);
      };
      img.onerror = () => {
        errorCount++;
        if (errorCount > 20) {
          setError(`Cannot reach phone at ${addr}. Check WiFi and ensure streaming is active.`);
          setStreamActive(false);
          setIsInitializing(false);
        } else {
          pollingRef.current = window.setTimeout(poll, Math.min(errorCount * 200, 2000));
        }
      };
      img.src = `${snapshotUrl}?t=${Date.now()}`;
    };

    poll();
  }, [isInitializing, settings.phoneCameraAddress, stopPolling]);

  useEffect(() => {
    stopPolling();
    stopUsbStream();
    setStreamActive(false);
    setError(null);

    if (settings.cameraType === CameraSource.USB) {
      startUsbCamera();
    } else if (settings.cameraType === CameraSource.IP) {
      startIpCamera();
    } else if (settings.cameraType === CameraSource.PHONE) {
      startPhoneCamera();
    }

    return () => {
      stopPolling();
      stopUsbStream();
    };
  }, [settings.cameraType, settings.selectedDeviceId, settings.ipCameraUrl, settings.phoneCameraAddress]);

  const handleManualCapture = useCallback(() => {
    if (!canvasRef.current || !streamActive || isProcessing) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onCaptureError?.('Ошибка canvas');
      return;
    }

    try {
      let w = 0, h = 0;
      if (settings.cameraType === CameraSource.USB && videoRef.current) {
        const video = videoRef.current;
        w = video.videoWidth;
        h = video.videoHeight;
        if (w < 1 || h < 1) {
          onCaptureError?.('Видео ещё не загружено');
          return;
        }
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(video, 0, 0, w, h);
      } else if (settings.cameraType === CameraSource.IP && ipImgRef.current) {
        const img = ipImgRef.current;
        w = img.naturalWidth || 640;
        h = img.naturalHeight || 480;
        if (w < 1 || h < 1) {
          onCaptureError?.('Изображение не загружено (CORS?)');
          return;
        }
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(img, 0, 0, w, h);
      } else if (settings.cameraType === CameraSource.PHONE && phoneImgRef.current) {
        const img = phoneImgRef.current;
        w = img.naturalWidth || 640;
        h = img.naturalHeight || 480;
        if (w < 1 || h < 1) {
          onCaptureError?.('Изображение не загружено');
          return;
        }
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(img, 0, 0, w, h);
      } else {
        onCaptureError?.('Источник не готов');
        return;
      }

      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      if (!dataUrl || dataUrl.length < 100) {
        onCaptureError?.('Не удалось получить кадр (tainted canvas)');
        return;
      }
      onCapture(dataUrl);
    } catch (err: any) {
      console.error('Capture error:', err);
      onCaptureError?.(err?.message || 'Ошибка съёмки');
    }
  }, [onCapture, onCaptureError, streamActive, isProcessing, settings.cameraType]);

  useImperativeHandle(ref, () => ({
    capture: handleManualCapture
  }));

  const getBoxStyle = (box: any, imgW?: number, imgH?: number) => {
    if (!box) return null;
    const w = imgW && imgW > 0 ? imgW : 640;
    const h = imgH && imgH > 0 ? imgH : 480;
    return {
      left: `${(box.xmin / w) * 100}%`,
      top: `${(box.ymin / h) * 100}%`,
      width: `${((box.xmax - box.xmin) / w) * 100}%`,
      height: `${((box.ymax - box.ymin) / h) * 100}%`,
    };
  };

  const renderBoundingBox = () => {
    if (!activeResult || !activeResult.box || !streamActive) return null;
    return (
      <div
        className="absolute border-2 border-indigo-500 bg-indigo-500/10 pointer-events-none transition-all duration-300 z-30 flex flex-col justify-end"
        style={getBoxStyle(activeResult.box, activeResult.imageWidth, activeResult.imageHeight) as React.CSSProperties}
      >
        <div className="bg-indigo-600 text-white text-[10px] px-2 py-0.5 font-bold whitespace-nowrap overflow-hidden text-ellipsis shadow-lg -mb-6 rounded-b">
          {activeResult.detectedText}
        </div>
        <div className="absolute -top-6 left-0 bg-emerald-500 text-white text-[10px] px-1 rounded-t flex items-center gap-1">
          <i className="fas fa-check-double text-[8px]"></i>
          {(activeResult.confidence * 100).toFixed(0)}%
        </div>
      </div>
    );
  };

  const renderRetryOverlay = (retryFn: () => void, title: string, subtitle: string, helpLines?: string[]) => {
    if (streamActive && !error) return null;
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-slate-900 z-10 p-6">
        <div className="max-w-md w-full animate-fadeIn text-center">
          <i className={`fas ${
            settings.cameraType === CameraSource.USB ? 'fa-video' :
            settings.cameraType === CameraSource.PHONE ? 'fa-mobile-alt' : 'fa-network-wired'
          } text-5xl text-indigo-500 mb-6 drop-shadow-[0_0_15px_rgba(99,102,241,0.5)]`}></i>
          <h3 className="text-2xl font-bold text-white mb-2">{error ? "Connection Error" : title}</h3>
          <p className="text-slate-400 mb-4 bg-slate-800/50 py-2 px-4 rounded-lg font-mono text-sm break-all">
            {subtitle}
          </p>
          {error && <p className="text-red-400 text-sm mb-4">{error}</p>}
          {helpLines && (
            <div className="text-xs text-slate-500 space-y-2 bg-slate-800/30 p-4 rounded-xl border border-slate-700/50 mb-4">
              {helpLines.map((line, i) => <p key={i}>{line}</p>)}
            </div>
          )}
          <button
            onClick={retryFn}
            disabled={isInitializing}
            className="px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold flex items-center gap-2 mx-auto"
          >
            {isInitializing ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-redo"></i>}
            {error ? "Retry" : "Connect"}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden group shadow-2xl border-4 border-slate-800">
      {settings.cameraType === CameraSource.USB && (
        <>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover transition-opacity duration-500 ${streamActive ? 'opacity-100' : 'opacity-0'}`}
          />
          {renderBoundingBox()}
          {renderRetryOverlay(startUsbCamera, "USB Camera", settings.selectedDeviceId || "Default System Camera")}
        </>
      )}

      {settings.cameraType === CameraSource.IP && (
        <>
          <img
            ref={ipImgRef}
            className={`w-full h-full object-cover transition-opacity duration-500 ${streamActive ? 'opacity-100' : 'opacity-0'}`}
            alt="IP Camera Stream"
          />
          {renderBoundingBox()}
          {renderRetryOverlay(startIpCamera, "Network Stream", settings.ipCameraUrl || "No endpoint configured", [
            "Ensure the IP camera provides an MJPEG stream or snapshot endpoint over HTTP.",
            "Common formats: /video, /mjpg/video.mjpg, /snapshot, /shot.jpg",
          ])}
        </>
      )}

      {settings.cameraType === CameraSource.PHONE && (
        <>
          <img
            ref={phoneImgRef}
            crossOrigin="anonymous"
            className={`w-full h-full object-cover transition-opacity duration-500 ${streamActive ? 'opacity-100' : 'opacity-0'}`}
            alt="Phone Camera"
          />
          {renderBoundingBox()}
          {renderRetryOverlay(startPhoneCamera, "Phone Camera", settings.phoneCameraAddress || "Not configured", [
            "1. Open Camera Stream on your phone",
            "2. Tap Start and note the IP:Port",
            "3. Enter the address in Settings → Phone Camera",
          ])}
        </>
      )}

      {streamActive && !settings.autoScanEnabled && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2">
          <button
            onClick={handleManualCapture}
            disabled={isProcessing}
            className={`h-16 w-16 rounded-full flex items-center justify-center bg-indigo-600 hover:bg-indigo-500 shadow-xl transition-opacity ${isProcessing ? 'animate-pulse opacity-90' : 'opacity-95 hover:opacity-100'}`}
          >
            {isProcessing ? <i className="fas fa-circle-notch fa-spin text-white"></i> : <i className="fas fa-camera text-white"></i>}
          </button>
          <span className="text-[10px] text-white/70 font-bold uppercase tracking-wider">Снимок</span>
        </div>
      )}

      {settings.autoScanEnabled && streamActive && (
        <div className="absolute bottom-6 right-6 z-20">
          <div className="bg-indigo-600/80 backdrop-blur-md px-4 py-2 rounded-full flex items-center gap-3 border border-white/20">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
            </span>
            <span className="text-xs font-bold text-white uppercase tracking-widest">Auto-Scanning</span>
          </div>
        </div>
      )}

      <canvas ref={canvasRef} className="hidden" />

      <div className="absolute top-6 left-6 z-20 flex gap-2">
        <div className="px-3 py-1 bg-black/50 backdrop-blur-md border border-white/10 rounded-full text-[10px] font-bold text-indigo-400 uppercase tracking-widest">
          {settings.cameraType} Mode
        </div>
      </div>
    </div>
  );
});

export default CameraView;
