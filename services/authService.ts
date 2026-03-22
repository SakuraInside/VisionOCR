import axios from 'axios';

import { getApiBasePath } from './apiConfig';

const API_BASE = getApiBasePath();

export interface AuthUser {
  id: string;
  username: string;
  isAdmin?: boolean;
}

export interface AuthResult {
  success: boolean;
  user?: AuthUser;
  error?: string;
}

export const authService = {
  async login(email: string, password: string): Promise<AuthResult> {
    try {
      const res = await axios.post(`${API_BASE}/auth/login`, { email, password }, { timeout: 8000 });
      return { success: true, user: res.data.user };
    } catch (e: any) {
      const msg = e.response?.data?.error || e.message;
      if (e.code === 'ECONNREFUSED' || e.code === 'ERR_NETWORK') {
        return { success: false, error: 'API недоступен. Запустите приложение заново.' };
      }
      if (e.response?.status === 503) {
        return { success: false, error: 'База данных не подключена. Настройте PostgreSQL в Settings.' };
      }
      return { success: false, error: msg || 'Ошибка входа' };
    }
  },

  async register(email: string, password: string): Promise<AuthResult> {
    try {
      const res = await axios.post(`${API_BASE}/auth/register`, { email, password }, { timeout: 8000 });
      return { success: true, user: res.data.user };
    } catch (e: any) {
      const msg = e.response?.data?.error || e.message;
      if (e.code === 'ECONNREFUSED' || e.code === 'ERR_NETWORK') {
        return { success: false, error: 'API недоступен. Запустите приложение заново.' };
      }
      if (e.response?.status === 503) {
        return { success: false, error: 'База данных не подключена. Настройте PostgreSQL в Settings.' };
      }
      if (e.response?.status === 409) {
        return { success: false, error: msg || 'Пользователь с такой почтой уже зарегистрирован' };
      }
      return { success: false, error: msg || 'Ошибка регистрации' };
    }
  },

  async forgotPassword(email: string): Promise<{ success: boolean; code?: string; sent?: boolean; error?: string }> {
    try {
      const res = await axios.post(`${API_BASE}/auth/forgot-password`, { email }, { timeout: 15000 });
      return { success: true, code: res.data.code, sent: res.data.sent };
    } catch (e: any) {
      const msg = e.response?.data?.error || e.message;
      if (e.code === 'ECONNREFUSED' || e.code === 'ERR_NETWORK') {
        return { success: false, error: 'API недоступен.' };
      }
      if (e.response?.status === 503) {
        return { success: false, error: 'База данных не подключена.' };
      }
      return { success: false, error: msg || 'Ошибка восстановления' };
    }
  },

  async resetPassword(email: string, code: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
    try {
      await axios.post(`${API_BASE}/auth/reset-password`, { email, code, newPassword }, { timeout: 8000 });
      return { success: true };
    } catch (e: any) {
      const msg = e.response?.data?.error || e.message;
      if (e.code === 'ECONNREFUSED' || e.code === 'ERR_NETWORK') {
        return { success: false, error: 'API недоступен.' };
      }
      return { success: false, error: msg || 'Ошибка сброса пароля' };
    }
  },

  async configureSmtp(config: { host: string; port?: number; secure?: boolean; user: string; password: string; from?: string }): Promise<{ success: boolean; error?: string }> {
    try {
      await axios.post(`${API_BASE}/configure-smtp`, config, { timeout: 5000 });
      return { success: true };
    } catch (e: any) {
      const msg = e.response?.data?.error || e.message;
      return { success: false, error: msg || 'Ошибка настройки SMTP' };
    }
  },

  async getSmtpStatus(): Promise<{ configured: boolean }> {
    try {
      const res = await axios.get(`${API_BASE}/smtp-status`, { timeout: 3000 });
      return { configured: !!res.data?.configured };
    } catch {
      return { configured: false };
    }
  },
};
