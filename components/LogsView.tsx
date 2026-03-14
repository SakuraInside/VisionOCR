import React, { useState, useEffect, useRef } from 'react';

interface LogEntry {
  time: string;
  source: string;
  type: string;
  text: string;
}

declare global {
  interface Window {
    electronAPI?: {
      getLogs: () => Promise<LogEntry[]>;
      subscribeLogs: (cb: (entry: LogEntry) => void) => () => void;
      getLogFiles: () => Promise<string[]>;
      readLogFile: (filename: string) => Promise<string>;
      getLogsDir: () => Promise<string>;
    };
  }
}

const LogsView: React.FC = () => {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [logFiles, setLogFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>('');
  const [logsDir, setLogsDir] = useState<string>('');
  const [mode, setMode] = useState<'live' | 'file'>('live');
  const [isElectron, setIsElectron] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const api = window.electronAPI;
    setIsElectron(!!api);
    if (!api) return;

    api.getLogs().then(setEntries);
    api.getLogFiles().then(setLogFiles);
    api.getLogsDir().then(setLogsDir);

    const unsub = api.subscribeLogs((entry) => {
      setEntries((prev) => [...prev.slice(-1999), entry]);
      if (containerRef.current) {
        containerRef.current.scrollTop = containerRef.current.scrollHeight;
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (mode === 'file' && selectedFile && window.electronAPI) {
      window.electronAPI.readLogFile(selectedFile).then(setFileContent);
    } else {
      setFileContent('');
    }
  }, [mode, selectedFile]);

  const refreshFiles = () => {
    window.electronAPI?.getLogFiles().then((files) => {
      setLogFiles(files);
      if (selectedFile && !files.includes(selectedFile)) setSelectedFile(files[0] || null);
    });
  };

  if (!isElectron) {
    return (
      <div className="p-8 h-full overflow-y-auto">
        <h2 className="text-3xl font-bold text-white mb-4">System Logs</h2>
        <div className="bg-slate-800 rounded-2xl p-8 border border-slate-700 text-center">
          <i className="fas fa-terminal text-4xl text-slate-500 mb-4"></i>
          <p className="text-slate-400">
            Просмотр логов доступен только в режиме <strong className="text-indigo-400">Electron</strong>.
          </p>
          <p className="text-sm text-slate-500 mt-2">
            Запустите: <code className="bg-slate-900 px-2 py-1 rounded">npm run electron:dev</code>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-8 h-full overflow-hidden flex flex-col">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-3xl font-bold text-white">System Logs</h2>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMode('live')}
            className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
              mode === 'live'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            <i className="fas fa-stream mr-2"></i>Live
          </button>
          <button
            onClick={() => {
              setMode('file');
              refreshFiles();
            }}
            className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
              mode === 'file'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            <i className="fas fa-file-alt mr-2"></i>Файлы
          </button>
          {mode === 'file' && (
            <button
              onClick={refreshFiles}
              className="px-3 py-2 rounded-xl bg-slate-700 text-slate-400 hover:text-indigo-400 transition-all"
              title="Обновить список"
            >
              <i className="fas fa-sync-alt"></i>
            </button>
          )}
        </div>
      </div>

      {mode === 'live' && (
        <div className="flex-1 flex flex-col min-h-0 bg-slate-800 rounded-2xl border border-slate-700 overflow-hidden">
          <div className="px-4 py-2 border-b border-slate-700 flex items-center gap-2 text-xs text-slate-500">
            <span>API + OCR stdout/stderr</span>
            {logsDir && (
              <span className="font-mono truncate" title={logsDir}>
                {logsDir}
              </span>
            )}
          </div>
          <div
            ref={containerRef}
            className="flex-1 overflow-y-auto p-4 font-mono text-sm custom-scrollbar"
          >
            {entries.map((e, i) => (
              <div
                key={i}
                className={`py-0.5 ${e.type === 'stderr' ? 'text-red-400' : 'text-slate-300'}`}
              >
                <span className="text-slate-500">{e.time}</span>{' '}
                <span className="text-indigo-400">[{e.source}]</span> {e.text}
              </div>
            ))}
            {entries.length === 0 && (
              <p className="text-slate-500 italic">Ожидание логов...</p>
            )}
          </div>
        </div>
      )}

      {mode === 'file' && (
        <div className="flex-1 flex gap-4 min-h-0">
          <div className="w-48 flex-shrink-0 bg-slate-800 rounded-2xl border border-slate-700 p-4 overflow-y-auto">
            <p className="text-xs text-slate-500 uppercase font-bold mb-2">Лог-файлы</p>
            {logFiles.map((f) => (
              <button
                key={f}
                onClick={() => setSelectedFile(f)}
                className={`block w-full text-left px-3 py-2 rounded-lg text-sm transition-all ${
                  selectedFile === f
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:bg-slate-700 hover:text-slate-200'
                }`}
              >
                {f}
              </button>
            ))}
            {logFiles.length === 0 && (
              <p className="text-slate-500 text-xs italic">Нет файлов</p>
            )}
          </div>
          <div className="flex-1 bg-slate-800 rounded-2xl border border-slate-700 overflow-hidden flex flex-col">
            {selectedFile ? (
              <>
                <div className="px-4 py-2 border-b border-slate-700 text-sm text-slate-500">
                  {selectedFile}
                </div>
                <div className="flex-1 overflow-y-auto p-4 font-mono text-sm whitespace-pre-wrap custom-scrollbar">
                  {fileContent || '—'}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-slate-500">
                Выберите файл
              </div>
            )}
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #334155; border-radius: 10px; }
      `}} />
    </div>
  );
};

export default LogsView;
