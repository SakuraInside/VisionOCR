
import React, { useRef, useEffect, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import { CameraSource, AppSettings, RecognitionResult } from '../types';

interface CameraViewProps {
  settings: AppSettings;
  onCapture: (base64Image: string) => void;
  isProcessing: boolean;
  activeResult: RecognitionResult | null;
  availableDevices: MediaDeviceInfo[];
}

export interface CameraViewHandle {
  capture: () => void;
}

const CameraView = forwardRef<CameraViewHandle, CameraViewProps>(({ settings, onCapture, isProcessing, activeResult, availableDevices }, ref) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [streamActive, setStreamActive] = useState(false);
  const [isInitializing, setIsInitializing] = useState(false);
  const [ipStreamError, setIpStreamError] = useState<string | null>(null);

  const startUsbCamera = useCallback(async () => {
    if (isInitializing) return;
    setIsInitializing(true);
    setError(null);
    setStreamActive(false);
    
    if (videoRef.current && videoRef.current.srcObject) {
      const tracks = (videoRef.current.srcObject as MediaStream).getTracks();
      tracks.forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }

    const deviceConstraint = settings.selectedDeviceId 
      ? { deviceId: { exact: settings.selectedDeviceId } } 
      : {};

    const constraints = [
      { video: { ...deviceConstraint, width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'environment' }, audio: false },
      { video: { ...deviceConstraint, width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'environment' }, audio: false },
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
      } catch (err: any) {
        setError("Playback failed. Please ensure hardware is available.");
      }
    } else {
      setError(`Camera Error: ${lastErr?.message || 'Source unreachable'}`);
    }
    setIsInitializing(false);
  }, [isInitializing, settings.selectedDeviceId]);

  const startIpCamera = useCallback(async () => {
    if (isInitializing) return;
    setIsInitializing(true);
    setError(null);
    setIpStreamError(null);
    setStreamActive(false);

    if (!settings.ipCameraUrl) {
      setIpStreamError("IP camera URL not configured");
      setIsInitializing(false);
      return;
    }

    try {
      if (imgRef.current) {
        imgRef.current.src = settings.ipCameraUrl;
        imgRef.current.onload = () => {
          setStreamActive(true);
          setIsInitializing(false);
        };
        imgRef.current.onerror = () => {
          setIpStreamError("Failed to load IP camera stream. Check URL and ensure MJPEG stream is available.");
          setIsInitializing(false);
        };
      }
    } catch (err: any) {
      setIpStreamError(`IP Camera Error: ${err.message}`);
      setIsInitializing(false);
    }
  }, [isInitializing, settings.ipCameraUrl]);

  useEffect(() => {
    if (settings.cameraType === CameraSource.USB) {
      startUsbCamera();
    } else if (settings.cameraType === CameraSource.IP) {
      startIpCamera();
    } else {
      setStreamActive(false);
    }
    return () => {
      if (videoRef.current && videoRef.current.srcObject) {
        (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
      }
    };
  }, [settings.cameraType, settings.selectedDeviceId, settings.ipCameraUrl]);

  const handleManualCapture = useCallback(() => {
    if (!canvasRef.current || !streamActive || isProcessing) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (settings.cameraType === CameraSource.USB && videoRef.current) {
      const video = videoRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      onCapture(canvas.toDataURL('image/jpeg', 0.8));
    } else if (settings.cameraType === CameraSource.IP && imgRef.current) {
      const img = imgRef.current;
      canvas.width = img.naturalWidth || 640;
      canvas.height = img.naturalHeight || 480;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      onCapture(canvas.toDataURL('image/jpeg', 0.8));
    }
  }, [onCapture, streamActive, isProcessing, settings.cameraType]);

  useImperativeHandle(ref, () => ({
    capture: handleManualCapture
  }));

  const getBoxStyle = (box: any) => {
    if (!box) return null;
    return {
      top: `${box.ymin / 10}%`,
      left: `${box.xmin / 10}%`,
      width: `${(box.xmax - box.xmin) / 10}%`,
      height: `${(box.ymax - box.ymin) / 10}%`,
    };
  };

  return (
    <div className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden group shadow-2xl border-4 border-slate-800">
      {settings.cameraType === CameraSource.USB ? (
        <>
          <video 
            ref={videoRef} 
            autoPlay 
            playsInline 
            muted
            className={`w-full h-full object-cover transition-opacity duration-500 ${streamActive ? 'opacity-100' : 'opacity-0'}`}
          />
          
          {activeResult && activeResult.box && streamActive && (
            <div 
              className="absolute border-2 border-indigo-500 bg-indigo-500/10 pointer-events-none transition-all duration-300 z-30 flex flex-col justify-end"
              style={getBoxStyle(activeResult.box) as React.CSSProperties}
            >
              <div className="bg-indigo-600 text-white text-[10px] px-2 py-0.5 font-bold whitespace-nowrap overflow-hidden text-ellipsis shadow-lg -mb-6 rounded-b">
                {activeResult.detectedText}
              </div>
              <div className="absolute -top-6 left-0 bg-emerald-500 text-white text-[10px] px-1 rounded-t flex items-center gap-1">
                <i className="fas fa-check-double text-[8px]"></i>
                {(activeResult.confidence * 100).toFixed(0)}%
              </div>
            </div>
          )}

          {(!streamActive || error) && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900 z-10 p-6">
              <button 
                onClick={startUsbCamera}
                disabled={isInitializing}
                className="px-8 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold flex items-center gap-2"
              >
                {isInitializing ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-redo"></i>}
                {error ? "Retry Camera" : "Start Camera"}
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <img
            ref={imgRef}
            className={`w-full h-full object-cover transition-opacity duration-500 ${streamActive ? 'opacity-100' : 'opacity-0'}`}
            alt="IP Camera Stream"
          />

          {activeResult && activeResult.box && streamActive && (
            <div
              className="absolute border-2 border-indigo-500 bg-indigo-500/10 pointer-events-none transition-all duration-300 z-30 flex flex-col justify-end"
              style={getBoxStyle(activeResult.box) as React.CSSProperties}
            >
              <div className="bg-indigo-600 text-white text-[10px] px-2 py-0.5 font-bold whitespace-nowrap overflow-hidden text-ellipsis shadow-lg -mb-6 rounded-b">
                {activeResult.detectedText}
              </div>
              <div className="absolute -top-6 left-0 bg-emerald-500 text-white text-[10px] px-1 rounded-t flex items-center gap-1">
                <i className="fas fa-check-double text-[8px]"></i>
                {(activeResult.confidence * 100).toFixed(0)}%
              </div>
            </div>
          )}

          {(!streamActive || ipStreamError) && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900 z-10 p-6">
              <div className="max-w-md w-full animate-fadeIn text-center">
                <i className="fas fa-network-wired text-5xl text-indigo-500 mb-6 drop-shadow-[0_0_15px_rgba(99,102,241,0.5)]"></i>
                <h3 className="text-2xl font-bold text-white mb-2">
                  {ipStreamError ? "Stream Error" : "Network Stream"}
                </h3>
                <p className="text-slate-400 mb-4 bg-slate-800/50 py-2 px-4 rounded-lg font-mono text-sm break-all">
                  {settings.ipCameraUrl || "No endpoint configured"}
                </p>
                {ipStreamError && (
                  <p className="text-red-400 text-sm mb-4">{ipStreamError}</p>
                )}
                <div className="text-xs text-slate-500 space-y-2 bg-slate-800/30 p-4 rounded-xl border border-slate-700/50">
                  <p>Ensure the IP camera provides an <b>MJPEG stream</b> over HTTP.</p>
                  <p>Common formats: <code>/video</code>, <code>/mjpg/video.mjpg</code>, <code>/stream</code></p>
                </div>
                <button
                  onClick={startIpCamera}
                  disabled={isInitializing}
                  className="mt-4 px-6 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold flex items-center gap-2 mx-auto"
                >
                  {isInitializing ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-redo"></i>}
                  {ipStreamError ? "Retry Stream" : "Start Stream"}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {streamActive && !settings.autoScanEnabled && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity z-20">
          <button 
            onClick={handleManualCapture}
            disabled={isProcessing}
            className={`h-16 w-16 rounded-full flex items-center justify-center bg-indigo-600 hover:bg-indigo-500 shadow-xl ${isProcessing ? 'animate-pulse bg-slate-700' : ''}`}
          >
            {isProcessing ? <i className="fas fa-circle-notch fa-spin text-white"></i> : <i className="fas fa-camera text-white"></i>}
          </button>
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
