/**
 * Базовый URL Node API (порт 3001).
 * В режиме Vite dev используем относительные пути + proxy в vite.config — тот же origin, без CORS.
 * В Electron / preview: http://127.0.0.1:3001
 * Переопределение: VITE_API_BASE=http://127.0.0.1:3001
 */
export function getApiOrigin(): string {
  const fromEnv = import.meta.env.VITE_API_BASE as string | undefined;
  if (fromEnv && String(fromEnv).trim()) {
    return String(fromEnv).replace(/\/$/, '');
  }
  if (import.meta.env.DEV) {
    return '';
  }
  return 'http://127.0.0.1:3001';
}

/** Префикс маршрутов Express: /api/... */
export function getApiBasePath(): string {
  const o = getApiOrigin();
  return o ? `${o}/api` : '/api';
}
