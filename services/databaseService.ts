import axios from 'axios';
import { RecognitionResult } from '../types';
import { getApiBasePath } from './apiConfig';

export interface DatabaseStatus {
  connected: boolean;
  error?: string;
}

const API_BASE = getApiBasePath();

function formatError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('econnrefused') || m.includes('enotfound')) return 'API недоступен. Выполните: npm install && cd server && npm install, затем перезапустите приложение.';
  if (m.includes('password') || m.includes('authentication')) return 'Неверный логин или пароль.';
  if (m.includes('does not exist') || m.includes('database')) return 'База данных не существует. Создайте: CREATE DATABASE vision_db;';
  if (m.includes('configure first') || m.includes('not configured')) return 'Введите строку подключения и нажмите «Проверить».';
  return msg;
}

class DatabaseService {
  private endpoint: string = '';
  private userId: string | null = null;

  configure(connectionString: string) {
    this.endpoint = (connectionString || '').trim();
  }

  setUserId(userId: string | null) {
    this.userId = userId;
  }

  async testConnection(): Promise<DatabaseStatus> {
    if (!this.endpoint) {
      return { connected: false, error: 'Введите строку подключения PostgreSQL' };
    }

    try {
      const cfgRes = await axios.post(`${API_BASE}/configure`, { connectionString: this.endpoint }, { timeout: 8000 });
      if (cfgRes.data?.success === false) {
        return { connected: false, error: formatError(cfgRes.data.error || 'Ошибка подключения') };
      }
    } catch (e: any) {
      if (e.code === 'ECONNREFUSED' || e.code === 'ERR_NETWORK') {
        return { connected: false, error: 'API недоступен. Перезапустите приложение.' };
      }
      const err = e.response?.data?.error || e.message;
      return { connected: false, error: formatError(err) };
    }

    try {
      const healthRes = await axios.get(`${API_BASE}/health`, { timeout: 5000 });
      const db = healthRes.data?.database;
      const ok = healthRes.status === 200 && db === 'connected';
      return {
        connected: ok,
        ...(ok ? {} : { error: db === 'not_configured' ? 'База не настроена' : 'Проверьте PostgreSQL' }),
      };
    } catch (e: any) {
      const err = e.response?.data?.error || e.message;
      return { connected: false, error: formatError(err) };
    }
  }

  async saveRecognitionResult(result: RecognitionResult): Promise<boolean> {
    if (!this.endpoint || !this.userId) return false;
    try {
      const res = await axios.post(`${API_BASE}/ocr-results`, {
        id: result.id,
        user_id: this.userId,
        timestamp: result.timestamp,
        detected_text: result.detectedText,
        object_description: result.objectDescription,
        confidence: result.confidence,
        image_url: result.imageUrl,
        bounding_box: result.box ? JSON.stringify(result.box) : null,
        image_width: result.imageWidth ?? null,
        image_height: result.imageHeight ?? null
      });
      return res.status === 201;
    } catch {
      return false;
    }
  }

  async getRecognitionResults(limit: number = 100): Promise<RecognitionResult[]> {
    if (!this.endpoint || !this.userId) return [];
    try {
      const params: Record<string, string | number> = { limit };
      params.userId = this.userId;
      const res = await axios.get(`${API_BASE}/ocr-results`, { params, timeout: 10000 });
      const rows = res.data || [];
      return rows.map((item: any) => ({
        id: item.id,
        timestamp: item.timestamp,
        detectedText: item.detected_text ?? '',
        objectDescription: item.object_description ?? '',
        confidence: item.confidence ?? 0,
        imageUrl: item.image_url ?? '',
        imageWidth: item.image_width ?? undefined,
        imageHeight: item.image_height ?? undefined,
        box: item.bounding_box != null
          ? (typeof item.bounding_box === 'string' ? JSON.parse(item.bounding_box) : item.bounding_box)
          : undefined
      }));
    } catch {
      return [];
    }
  }

  async deleteRecognitionResult(id: string): Promise<boolean> {
    if (!this.endpoint || !this.userId) return false;
    try {
      const params = { userId: this.userId };
      const res = await axios.delete(`${API_BASE}/ocr-results/${id}`, { params, timeout: 5000 });
      return res.status === 200;
    } catch {
      return false;
    }
  }

  async exportToSQL(): Promise<string> {
    if (!this.userId) throw new Error('User is not set');
    const params = { userId: this.userId };
    const res = await axios.get(`${API_BASE}/export/sql`, { params, timeout: 15000 });
    return res.data;
  }
}

export const databaseService = new DatabaseService();
