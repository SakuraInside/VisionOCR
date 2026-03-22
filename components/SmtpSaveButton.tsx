import React, { useState } from 'react';
import { authService } from '../services/authService';
import type { AppSettings } from '../types';

const SmtpSaveButton: React.FC<{ settings: AppSettings }> = ({ settings }) => {
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const handleSave = async () => {
    if (!settings.smtpHost?.trim() || !settings.smtpUser?.trim() || !settings.smtpPassword?.trim()) {
      setMsg('Заполните хост, логин и пароль');
      setTimeout(() => setMsg(null), 3000);
      return;
    }
    setLoading(true);
    setMsg(null);
    try {
      const r = await authService.configureSmtp({
        host: settings.smtpHost.trim(),
        port: settings.smtpPort || 587,
        secure: settings.smtpSecure,
        user: settings.smtpUser.trim(),
        password: settings.smtpPassword,
        from: settings.smtpFrom?.trim() || undefined,
      });
      setMsg(r.success ? 'Настройки SMTP сохранены' : (r.error || 'Ошибка'));
    } catch {
      setMsg('Ошибка сохранения');
    } finally {
      setLoading(false);
    }
    setTimeout(() => setMsg(null), 3000);
  };

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={handleSave}
        disabled={loading}
        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg font-bold"
      >
        {loading ? 'Сохранение...' : 'Сохранить SMTP'}
      </button>
      {msg && <span className={`text-sm ${msg.startsWith('Настройки') ? 'text-emerald-400' : 'text-amber-400'}`}>{msg}</span>}
    </div>
  );
};

export default SmtpSaveButton;
