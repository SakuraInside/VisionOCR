
import React, { useRef, useEffect, useState, Suspense, lazy } from 'react';
import Sidebar from './components/Sidebar';
import LoginView from './components/LoginView';
import { useAuth } from './contexts/AuthContext';
import { databaseService } from './services/databaseService';
import { authService } from './services/authService';
import CameraView, { CameraViewHandle } from './components/CameraView';

const LogsView = lazy(() => import('./components/LogsView'));
import { AppProvider, useAppContext } from './contexts/AppContext';
import { CameraSource } from './types';
import SmtpSaveButton from './components/SmtpSaveButton';

const AppContent: React.FC = () => {
  const {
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
    setActiveTab,
    setSettings,
    setHistory,
    setSelectedSnapshot,
    handleCapture,
    setCaptureError,
    refreshOcrStatus,
    handleExportPdf,
    getBoxStyle,
    refreshDevices,
    setLastResult,
    testDatabaseConnection,
    loadHistoryFromDatabase,
    deleteResultFromDatabase,
    registerAutoScanCapture,
  } = useAppContext();

  const cameraRef = useRef<CameraViewHandle>(null);

  React.useEffect(() => {
    registerAutoScanCapture(() => {
      cameraRef.current?.capture();
    });
    return () => registerAutoScanCapture(null);
  }, [registerAutoScanCapture]);

  const renderDashboard = () => (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 p-8 h-full overflow-y-auto">
      <div className="lg:col-span-2 space-y-6">
        <CameraView
          ref={cameraRef}
          settings={settings}
          onCapture={handleCapture}
          onCaptureError={setCaptureError}
          isProcessing={isProcessing}
          activeResult={lastResult}
          availableDevices={availableDevices}
          onUsbStreamReady={refreshDevices}
        />

        <div className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-xl">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-4">
              <h3 className="text-lg font-bold flex items-center gap-2 text-indigo-400">
                <i className="fas fa-eye"></i>
                Visual Engine
              </h3>
              <div className="h-4 w-[1px] bg-slate-700"></div>
              {settings.ocrEngine === 'local' && ocrServerAvailable === false && (
                <div className="flex flex-col gap-2">
                  <span className="flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-bold">
                    <i className="fas fa-exclamation-triangle"></i>
                    OCR сервер недоступен
                  </span>
                  <p className="text-xs text-slate-500 max-w-sm">
                    <code className="bg-slate-800 px-1 rounded">npm run dev:all</code> или{' '}
                    <code className="bg-slate-800 px-1 rounded">start:api</code> +{' '}
                    <code className="bg-slate-800 px-1 rounded">start:ocr</code>
                  </p>
                </div>
              )}
              {settings.ocrEngine === 'gemini' && ocrServerAvailable === false && (
                <div className="flex flex-col gap-2">
                  <span className="flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-bold">
                    <i className="fas fa-exclamation-triangle"></i>
                    Нет ключа Gemini
                  </span>
                  <p className="text-xs text-slate-400 max-w-md">
                    Ключ в процессе Python:{' '}
                    <code className="bg-slate-800 px-1 rounded">VISIONOCR_GEMINI_API_KEY</code> (рядом с{' '}
                    <code className="bg-slate-800 px-1 rounded">start:ocr</code>) или в{' '}
                    <code className="bg-slate-800 px-1 rounded">.env</code>:{' '}
                    <code className="bg-slate-800 px-1 rounded">VITE_GEMINI_API_KEY</code>.
                  </p>
                </div>
              )}
              {ocrServerAvailable === true && (
                <span className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-xs font-bold">
                  <i className="fas fa-check-circle"></i>
                  {settings.ocrEngine === 'gemini' ? 'Gemini готов' : 'OCR готов'}
                </span>
              )}
              <button
                onClick={refreshOcrStatus}
                className="text-xs text-slate-500 hover:text-indigo-400 flex items-center gap-1 transition-colors"
                title="Проверить OCR"
              >
                <i className="fas fa-sync-alt"></i> Проверить
              </button>
              <button
                onClick={() => setSettings({...settings, autoScanEnabled: !settings.autoScanEnabled})}
                className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold transition-all ${
                  settings.autoScanEnabled ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-slate-700 text-slate-400 border border-slate-600'
                }`}
              >
                <i className={`fas ${settings.autoScanEnabled ? 'fa-toggle-on' : 'fa-toggle-off'} text-sm`}></i>
                {settings.autoScanEnabled ? 'Auto-Scan ON' : 'Auto-Scan OFF'}
              </button>
            </div>
            <span className="text-[10px] text-slate-500 font-mono uppercase">
              {settings.ocrEngine === 'gemini' ? 'Model: Gemini (hub)' : 'Model: PaddleOCR (local)'}
            </span>
          </div>
          
          {lastResult ? (
            <div className="grid grid-cols-2 gap-6 animate-fadeIn">
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] text-slate-500 uppercase font-bold tracking-widest">Detection Stream</label>
                  <p className="text-2xl font-mono text-indigo-400 bg-indigo-500/5 p-4 rounded-xl border border-indigo-500/20 mt-1 shadow-inner break-words">
                    {lastResult.detectedText}
                  </p>
                </div>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] text-slate-500 uppercase font-bold tracking-widest">Confidence Level</label>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex-1 h-2 bg-slate-700 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-500" style={{ width: `${lastResult.confidence * 100}%` }}></div>
                    </div>
                    <span className="text-indigo-400 font-mono text-sm">{(lastResult.confidence * 100).toFixed(1)}%</span>
                  </div>
                </div>
                <p className="text-xs text-slate-400 italic">Record committed to persistent session history.</p>
              </div>
            </div>
          ) : (
            <div className="h-32 flex flex-col items-center justify-center border-2 border-dashed border-slate-700 rounded-xl text-slate-500">
              <i className="fas fa-barcode-read text-2xl mb-2 opacity-20"></i>
              <p className="text-sm">{ocrFeedback || 'Наведите камеру на текст и нажмите кнопку съёмки'}</p>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-6">
        <div className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-xl h-full flex flex-col">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
            <i className="fas fa-stream text-indigo-400"></i>
            Archived Snapshots
          </h3>
          <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar">
            {history.slice(0, 10).map((item) => (
              <div 
                key={item.id} 
                onClick={() => setSelectedSnapshot(item)}
                className="bg-slate-900/50 p-3 rounded-xl border border-slate-700 flex gap-3 group hover:border-indigo-500/50 transition-all cursor-pointer"
              >
                <div className="relative w-20 h-20 rounded-lg bg-slate-800 overflow-hidden flex-shrink-0 border border-slate-700">
                  <img src={item.imageUrl} alt="captured" className="w-full h-full object-cover grayscale group-hover:grayscale-0 transition-all" />
                  <div className="absolute inset-0 bg-indigo-600/20 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                </div>
                <div className="flex-1 min-w-0 flex flex-col justify-center">
                  <p className="text-indigo-400 font-mono text-xs truncate font-bold">{item.detectedText}</p>
                  <p className="text-[10px] text-slate-500 mt-1 uppercase tracking-tighter">{item.timestamp}</p>
                </div>
              </div>
            ))}
            {history.length === 0 && <p className="text-xs text-slate-600 text-center py-10 italic">No snapshots logged yet</p>}
          </div>
        </div>
      </div>
    </div>
  );

  const renderHistory = () => (
    <div className="p-8 h-full overflow-hidden flex flex-col">
      <div className="flex justify-between items-end mb-8">
        <div>
          <h2 className="text-3xl font-bold text-white">Records Vault</h2>
          <p className="text-slate-400">Historical database of all visual character captures</p>
        </div>
        <button 
          onClick={handleExportPdf}
          className="bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-xl flex items-center gap-2 shadow-lg shadow-indigo-600/20 transition-all"
        >
          <i className="fas fa-file-pdf"></i>
          Export PDF Report
        </button>
      </div>

      <div className="bg-slate-800 rounded-2xl border border-slate-700 flex-1 overflow-hidden flex flex-col shadow-2xl">
        <div className="overflow-x-auto flex-1 custom-scrollbar">
          <table className="w-full text-left">
            <thead className="bg-slate-900 sticky top-0 z-10 text-slate-500 text-[10px] uppercase tracking-widest border-b border-slate-700">
              <tr>
                <th className="px-6 py-5 font-bold">Snapshot</th>
                <th className="px-6 py-5 font-bold">Detected Value</th>
                <th className="px-6 py-5 font-bold">Confidence</th>
                <th className="px-6 py-5 font-bold">Logged At</th>
                <th className="px-6 py-5 font-bold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700">
              {history.map((item) => (
                <tr 
                  key={item.id} 
                  className="hover:bg-indigo-500/5 transition-colors group cursor-pointer"
                  onClick={() => setSelectedSnapshot(item)}
                >
                  <td className="px-6 py-4">
                    <div className="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-700 group-hover:border-indigo-500/50">
                      <img src={item.imageUrl} className="w-full h-full object-cover" alt="scan" />
                    </div>
                  </td>
                  <td className="px-6 py-4 font-mono text-indigo-400 font-bold">{item.detectedText}</td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                       <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>
                       <span className="text-xs text-slate-300 font-bold">{(item.confidence * 100).toFixed(0)}%</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-slate-500 text-xs">{item.timestamp}</td>
                  <td className="px-6 py-4">
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        // Delete from database first
                        const deleted = await deleteResultFromDatabase(item.id);
                        if (deleted || !databaseStatus.connected) {
                          // Remove from local state
                          setHistory(prev => prev.filter(h => h.id !== item.id));
                        }
                      }}
                      className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-red-500/20 text-slate-600 hover:text-red-400 transition-all"
                    >
                      <i className="fas fa-trash-alt text-sm"></i>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderSettings = () => (
    <div className="p-8 max-w-4xl mx-auto w-full min-h-[600px] pb-20 bg-slate-900">
      <h2 className="text-3xl font-bold text-white mb-8">System Configuration</h2>
      
      <div className="space-y-8">
        <section className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-lg">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <i className="fas fa-bolt text-indigo-400"></i>
            Auto-Detection Strategy
          </h3>
          <div className="space-y-6">
            <div className="flex items-center justify-between p-4 bg-slate-900 rounded-xl border border-slate-700">
              <div>
                <p className="font-bold">Continuous Monitoring</p>
                <p className="text-xs text-slate-500">Периодический захват кадра с распознаванием</p>
              </div>
              <button 
                onClick={() => setSettings({...settings, autoScanEnabled: !settings.autoScanEnabled})}
                className={`w-14 h-7 rounded-full transition-all relative p-1 ${settings.autoScanEnabled ? 'bg-indigo-600' : 'bg-slate-700'}`}
              >
                <div className={`w-5 h-5 bg-white rounded-full transition-all ${settings.autoScanEnabled ? 'translate-x-7' : 'translate-x-0'}`}></div>
              </button>
            </div>
            
            <div className="space-y-3">
              <label className="text-sm font-bold text-slate-400">Polling Interval (Seconds)</label>
              <div className="flex items-center gap-4">
                <input 
                  type="range" 
                  min="2" 
                  max="30" 
                  value={settings.autoScanInterval}
                  onChange={(e) => setSettings({...settings, autoScanInterval: parseInt(e.target.value)})}
                  className="flex-1 accent-indigo-500"
                />
                <span className="w-12 text-center font-mono text-indigo-400 bg-slate-900 py-1 rounded border border-slate-700">{settings.autoScanInterval}s</span>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-lg">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <i className="fas fa-brain text-indigo-400"></i>
            OCR Engine
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Локальный движок — PaddleOCR через API. Режим <span className="text-slate-400">Gemini (hub)</span> — тот же промпт и схема JSON, что в{' '}
            <code className="bg-slate-900 px-1 rounded">visionocr-hub.zip</code>.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setSettings({ ...settings, ocrEngine: 'local' })}
              className={`p-5 rounded-2xl border-2 transition-all text-left ${
                settings.ocrEngine === 'local' ? 'border-indigo-600 bg-indigo-600/5' : 'border-slate-700 hover:border-slate-600'
              }`}
            >
              <i className="fas fa-server text-xl mb-2 text-indigo-400"></i>
              <p className="font-bold">Локальный PaddleOCR</p>
              <p className="text-[10px] text-slate-500 mt-1">API + Python OCR</p>
            </button>
            <button
              type="button"
              onClick={() => setSettings({ ...settings, ocrEngine: 'gemini' })}
              className={`p-5 rounded-2xl border-2 transition-all text-left ${
                settings.ocrEngine === 'gemini' ? 'border-indigo-600 bg-indigo-600/5' : 'border-slate-700 hover:border-slate-600'
              }`}
            >
              <i className="fas fa-cloud text-xl mb-2 text-indigo-400"></i>
              <p className="font-bold">Gemini (hub)</p>
              <p className="text-[10px] text-slate-500 mt-1">
                Сервер: VISIONOCR_GEMINI_API_KEY · браузер: VITE_GEMINI_API_KEY
              </p>
            </button>
          </div>
        </section>

        <section className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-lg">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <i className="fas fa-image text-indigo-400"></i>
            Capture Quality
          </h3>
          <div className="space-y-6">
            <div className="flex items-center justify-between p-4 bg-slate-900 rounded-xl border border-slate-700">
              <div>
                <p className="font-bold">Training Mode</p>
                <p className="text-xs text-slate-500">Prefer higher resolution and lossless captures for dataset сбор</p>
              </div>
              <button
                onClick={() => setSettings({ ...settings, trainingMode: !settings.trainingMode })}
                className={`w-14 h-7 rounded-full transition-all relative p-1 ${settings.trainingMode ? 'bg-indigo-600' : 'bg-slate-700'}`}
              >
                <div className={`w-5 h-5 bg-white rounded-full transition-all ${settings.trainingMode ? 'translate-x-7' : 'translate-x-0'}`}></div>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-bold text-slate-400">Image Format</label>
                <select
                  value={settings.captureFormat}
                  onChange={(e) => setSettings({ ...settings, captureFormat: e.target.value as 'jpeg' | 'png' })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-200"
                >
                  <option value="jpeg">JPEG (smaller)</option>
                  <option value="png">PNG (lossless)</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-bold text-slate-400">JPEG Quality</label>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min="0.7"
                    max="1"
                    step="0.01"
                    value={settings.captureQuality}
                    onChange={(e) => setSettings({ ...settings, captureQuality: parseFloat(e.target.value) })}
                    disabled={settings.captureFormat !== 'jpeg'}
                    className="flex-1 accent-indigo-500"
                  />
                  <span className="w-12 text-center font-mono text-indigo-400 bg-slate-900 py-1 rounded border border-slate-700">
                    {settings.captureQuality.toFixed(2)}
                  </span>
                </div>
                {settings.captureFormat !== 'jpeg' && (
                  <p className="text-[10px] text-slate-500">Quality applies to JPEG only.</p>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-lg">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-bold flex items-center gap-2 text-indigo-400">
              <i className="fas fa-camera"></i>
              Hardware IO
            </h3>
            <button 
              onClick={refreshDevices}
              className="text-xs text-slate-400 hover:text-indigo-400 flex items-center gap-1 transition-colors"
            >
              <i className="fas fa-sync-alt"></i> Refresh Devices
            </button>
          </div>
          
          <div className="grid grid-cols-3 gap-4 mb-6">
            <button 
              onClick={() => setSettings({...settings, cameraType: CameraSource.USB})}
              className={`p-6 rounded-2xl border-2 transition-all text-left group ${settings.cameraType === CameraSource.USB ? 'border-indigo-600 bg-indigo-600/5' : 'border-slate-700 hover:border-slate-600'}`}
            >
              <i className="fas fa-plug text-2xl mb-3 group-hover:scale-110 transition-transform"></i>
              <p className="font-bold">Direct USB</p>
              <p className="text-xs text-slate-500 mt-1">Locally attached cameras</p>
            </button>
            <button 
              onClick={() => setSettings({...settings, cameraType: CameraSource.PHONE})}
              className={`p-6 rounded-2xl border-2 transition-all text-left group ${settings.cameraType === CameraSource.PHONE ? 'border-indigo-600 bg-indigo-600/5' : 'border-slate-700 hover:border-slate-600'}`}
            >
              <i className="fas fa-mobile-alt text-2xl mb-3 group-hover:scale-110 transition-transform"></i>
              <p className="font-bold">Phone Camera</p>
              <p className="text-xs text-slate-500 mt-1">Camera Stream companion app</p>
            </button>
            <button 
              onClick={() => setSettings({...settings, cameraType: CameraSource.IP})}
              className={`p-6 rounded-2xl border-2 transition-all text-left group ${settings.cameraType === CameraSource.IP ? 'border-indigo-600 bg-indigo-600/5' : 'border-slate-700 hover:border-slate-600'}`}
            >
              <i className="fas fa-satellite-dish text-2xl mb-3 group-hover:scale-110 transition-transform"></i>
              <p className="font-bold">Network/IP</p>
              <p className="text-xs text-slate-500 mt-1">Remote MJPEG/HTTP endpoints</p>
            </button>
          </div>

          {settings.cameraType === CameraSource.USB && (
            <div className="space-y-3 animate-fadeIn">
              <label className="text-sm font-bold text-slate-400">Active USB Device</label>
              <select
                value={settings.selectedDeviceId}
                onChange={(e) => setSettings({...settings, selectedDeviceId: e.target.value})}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-200"
              >
                <option value="">
                  Default System Camera {availableDevices.length > 0 ? `(${availableDevices.length} available)` : '(none detected)'}
                </option>
                {availableDevices.map(device => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `Camera ${device.deviceId.slice(0, 8)}...`}
                  </option>
                ))}
              </select>
              {availableDevices.length === 0 && (
                <p className="text-xs text-amber-400 mt-2">
                  <i className="fas fa-exclamation-triangle mr-1"></i>
                  No cameras detected. Ensure camera permissions are granted and devices are connected.
                </p>
              )}
            </div>
          )}

          {settings.cameraType === CameraSource.PHONE && (
            <div className="space-y-3 animate-fadeIn">
              <label className="text-sm font-bold text-slate-400">Phone Address (IP:Port)</label>
              <div className="relative">
                <i className="fas fa-mobile-alt absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"></i>
                <input 
                  type="text" 
                  value={settings.phoneCameraAddress}
                  onChange={(e) => setSettings({...settings, phoneCameraAddress: e.target.value})}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-12 pr-4 py-3 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-200 font-mono text-sm"
                  placeholder="192.168.0.107:8080"
                />
              </div>
              <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-700/50 space-y-2">
                <p className="text-xs text-slate-400"><i className="fas fa-info-circle text-indigo-400 mr-1"></i> How to connect:</p>
                <ol className="text-xs text-slate-500 list-decimal pl-4 space-y-1">
                  <li>Install <b className="text-slate-300">Camera Stream</b> on your Android phone</li>
                  <li>Connect phone to the <b className="text-slate-300">same WiFi</b> as this computer</li>
                  <li>Tap <b className="text-slate-300">Start</b> in the app — it will show IP:Port</li>
                  <li>Enter the address above and switch to Dashboard</li>
                </ol>
              </div>
            </div>
          )}

          {settings.cameraType === CameraSource.IP && (
            <div className="space-y-3 animate-fadeIn">
              <label className="text-sm font-bold text-slate-400">IP Camera Stream URL</label>
              <div className="relative">
                <i className="fas fa-link absolute left-4 top-1/2 -translate-y-1/2 text-slate-500"></i>
                <input 
                  type="text" 
                  value={settings.ipCameraUrl}
                  onChange={(e) => setSettings({...settings, ipCameraUrl: e.target.value})}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-12 pr-4 py-3 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-200 font-mono text-sm"
                  placeholder="http://192.168.1.50:8080/video"
                />
              </div>
              <p className="text-[10px] text-slate-500 italic">Supports MJPEG over HTTP. Use a bridge service for RTSP streams.</p>
            </div>
          )}
        </section>

        <section className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-lg">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <i className="fas fa-robot text-indigo-400"></i>
            Локальный OCR (Paddle)
          </h3>
          <div className="flex items-center justify-between p-4 bg-slate-900 rounded-xl border border-slate-700 mb-4">
            <div>
              <p className="font-bold">Порт 5555</p>
              <p className={`text-sm ${ocrServerAvailable ? 'text-emerald-400' : ocrServerAvailable === false ? 'text-amber-400' : 'text-slate-500'}`}>
                {ocrServerAvailable === true ? 'Доступен' : ocrServerAvailable === false ? 'Недоступен' : 'Проверка…'}
              </p>
            </div>
            <button
              onClick={refreshOcrStatus}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold flex items-center gap-2 transition-all"
            >
              <i className="fas fa-sync-alt text-sm"></i>
              Проверить
            </button>
          </div>
          {settings.ocrEngine === 'local' && ocrServerAvailable === false && (
            <p className="text-xs text-slate-500">
              Первый раз: <code className="bg-slate-900 px-1 rounded">ocr-server\install.bat</code>. Запуск:{' '}
              <code className="bg-slate-900 px-1 rounded">npm run start:ocr</code> и{' '}
              <code className="bg-slate-900 px-1 rounded">npm run start:api</code>.
            </p>
          )}
        </section>

        <section className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-lg">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <i className="fas fa-envelope text-indigo-400"></i>
            SMTP (отправка кода восстановления)
          </h3>
          <div className="space-y-4">
            <p className="text-sm text-slate-400">Настройте SMTP для отправки кода восстановления пароля на почту. Gmail: укажите хост smtp.gmail.com, порт 587, включите «Приложения с паролем».</p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-bold text-slate-400 block mb-2">Хост</label>
                <input
                  type="text"
                  value={settings.smtpHost}
                  onChange={(e) => setSettings({ ...settings, smtpHost: e.target.value })}
                  placeholder="smtp.gmail.com"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="text-sm font-bold text-slate-400 block mb-2">Порт</label>
                <input
                  type="number"
                  value={settings.smtpPort}
                  onChange={(e) => setSettings({ ...settings, smtpPort: parseInt(e.target.value) || 587 })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 text-sm"
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="smtpSecure"
                checked={settings.smtpSecure}
                onChange={(e) => setSettings({ ...settings, smtpSecure: e.target.checked })}
                className="rounded accent-indigo-500"
              />
              <label htmlFor="smtpSecure" className="text-sm text-slate-400">SSL/TLS (порт 465)</label>
            </div>
            <div>
              <label className="text-sm font-bold text-slate-400 block mb-2">Логин (email)</label>
              <input
                type="text"
                value={settings.smtpUser}
                onChange={(e) => setSettings({ ...settings, smtpUser: e.target.value })}
                placeholder="user@gmail.com"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="text-sm font-bold text-slate-400 block mb-2">Пароль</label>
              <input
                type="password"
                value={settings.smtpPassword}
                onChange={(e) => setSettings({ ...settings, smtpPassword: e.target.value })}
                placeholder="••••••••"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="text-sm font-bold text-slate-400 block mb-2">Отправитель (откуда)</label>
              <input
                type="text"
                value={settings.smtpFrom}
                onChange={(e) => setSettings({ ...settings, smtpFrom: e.target.value })}
                placeholder="VisionOCR &lt;user@gmail.com&gt;"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-200 text-sm"
              />
            </div>
            <SmtpSaveButton settings={settings} />
          </div>
        </section>

        <section className="bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-lg">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <i className="fas fa-database text-indigo-400"></i>
            PostgreSQL
          </h3>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-bold text-slate-400 block mb-1">??????? ????? ??</label>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => setSettings({ ...settings, dbEndpoint: 'postgresql://admin:password@localhost:5432/vision_db' })}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition-all border ${
                    settings.dbEndpoint?.includes('/vision_db') ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  vision_db
                </button>
                <button
                  onClick={() => setSettings({ ...settings, dbEndpoint: 'postgresql://admin:password@localhost:5432/vision_dbEgor' })}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition-all border ${
                    settings.dbEndpoint?.includes('/vision_dbEgor') ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-800 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  vision_dbEgor
                </button>
              </div>
              <p className="text-[10px] text-slate-500">??????? ??? ??????????? ?????? ???????????.</p>
            </div>

            <div>
              <label className="text-sm font-bold text-slate-400 block mb-2">Строка подключения</label>
              <input
                type="text"
                value={settings.dbEndpoint}
                onChange={(e) => setSettings({ ...settings, dbEndpoint: e.target.value })}
                placeholder="postgresql://user:password@localhost:5432/vision_db"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 focus:ring-2 focus:ring-indigo-500 outline-none text-slate-200 font-mono text-sm"
              />
            </div>
            <div className="flex items-center justify-between p-4 bg-slate-900 rounded-xl border border-slate-700">
              <div>
                <p className="font-bold">Статус</p>
                <p className={`text-sm ${databaseStatus.connected ? 'text-emerald-400' : 'text-red-400'}`}>
                  {databaseStatus.connected ? 'Подключено' : 'Нет подключения'}
                </p>
                {databaseStatus.error && (
                  <p className="text-xs text-red-400 mt-1 max-w-xs truncate" title={databaseStatus.error}>
                    {databaseStatus.error}
                  </p>
                )}
              </div>
              <button
                onClick={testDatabaseConnection}
                disabled={!settings.dbEndpoint?.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg font-bold flex items-center gap-2 transition-all"
              >
                <i className="fas fa-plug text-sm"></i>
                Проверить
              </button>
            </div>
            {databaseStatus.connected && (
              <button
                onClick={loadHistoryFromDatabase}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold flex items-center justify-center gap-2 transition-all"
              >
                <i className="fas fa-download"></i>
                Загрузить из базы
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-slate-900 text-slate-100 font-sans selection:bg-indigo-500/30">
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
      <main className="flex-1 min-w-0 relative flex flex-col">
        <div className="absolute inset-0 overflow-y-auto overflow-x-hidden">
          {activeTab === 'dashboard' && renderDashboard()}
          {activeTab === 'history' && renderHistory()}
          {activeTab === 'logs' && (
            <Suspense fallback={<div className="p-8 text-slate-400 text-sm">Загрузка журнала…</div>}>
              <LogsView />
            </Suspense>
          )}
          {activeTab === 'settings' && renderSettings()}
        </div>
      </main>

      {/* Detail Viewer Modal */}
      {selectedSnapshot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-8 bg-slate-950/90 backdrop-blur-sm animate-fadeIn"
          onClick={() => setSelectedSnapshot(null)}
        >
          <div
            className="relative max-w-5xl w-full bg-slate-900 rounded-3xl overflow-hidden shadow-2xl border border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedSnapshot(null)}
              className="absolute top-6 right-6 z-50 w-12 h-12 rounded-full bg-black/40 backdrop-blur-md text-white hover:bg-black/60 transition-all flex items-center justify-center border border-white/10"
            >
              <i className="fas fa-times text-xl"></i>
            </button>

            <div className="flex flex-col md:flex-row h-[80vh]">
              <div className="relative flex-1 bg-black flex items-center justify-center overflow-hidden">
                <img
                  src={selectedSnapshot.imageUrl}
                  className="max-w-full max-h-full object-contain"
                  alt="Snapshot"
                />

                {selectedSnapshot.box && (
                  <div
                    className="absolute border-2 border-indigo-500 bg-indigo-500/10 pointer-events-none z-30 flex flex-col justify-end"
                    style={
                      getBoxStyle(
                        selectedSnapshot.box,
                        selectedSnapshot.imageWidth,
                        selectedSnapshot.imageHeight
                      ) as React.CSSProperties
                    }
                  >
                    <div className="bg-indigo-600 text-white text-xs px-2 py-1 font-bold shadow-lg -mb-8 rounded-b">
                      {selectedSnapshot.detectedText}
                    </div>
                  </div>
                )}
              </div>

              <div className="w-full md:w-80 bg-slate-800 p-8 flex flex-col gap-6 overflow-y-auto">
                <div>
                  <label className="text-[10px] text-slate-500 uppercase font-bold tracking-widest block mb-2">Recognition Data</label>
                  <h3 className="text-3xl font-mono text-indigo-400 font-bold break-words">
                    {selectedSnapshot.detectedText}
                  </h3>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] text-slate-500 uppercase font-bold tracking-widest block mb-1">Object Context</label>
                    <p className="text-slate-300 text-sm">{selectedSnapshot.objectDescription}</p>
                  </div>

                  <div>
                    <label className="text-[10px] text-slate-500 uppercase font-bold tracking-widest block mb-1">Log Timestamp</label>
                    <p className="text-slate-300 text-sm font-mono">{selectedSnapshot.timestamp}</p>
                  </div>

                  <div>
                    <label className="text-[10px] text-slate-500 uppercase font-bold tracking-widest block mb-2">Confidence Score</label>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-2 bg-slate-700 rounded-full overflow-hidden">
                        <div className="h-full bg-indigo-500" style={{ width: `${selectedSnapshot.confidence * 100}%` }}></div>
                      </div>
                      <span className="text-indigo-400 font-mono text-sm">{(selectedSnapshot.confidence * 100).toFixed(1)}%</span>
                    </div>
                  </div>
                </div>

                <div className="mt-auto pt-6 border-t border-slate-700">
                  <button
                    onClick={() => {
                      const link = document.createElement('a');
                      link.href = selectedSnapshot.imageUrl;
                      link.download = `ocr_capture_${selectedSnapshot.id}.jpg`;
                      link.click();
                    }}
                    className="w-full py-3 bg-slate-700 hover:bg-slate-600 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2"
                  >
                    <i className="fas fa-download"></i>
                    Download Frame
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes fadeIn {
          from { opacity: 0; transform: scale(0.95) translateY(10px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        .animate-fadeIn {
          animation: fadeIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; border-radius: 10px; }
      `}} />
    </div>
  );
};

const App: React.FC = () => {
  const { isAuthenticated, user } = useAuth();

  useEffect(() => {
    databaseService.setUserId(user?.isAdmin ? null : (user?.id ?? null));
  }, [user?.id, user?.isAdmin]);

  if (!isAuthenticated) {
    return <LoginView />;
  }

  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
};

export default App;
