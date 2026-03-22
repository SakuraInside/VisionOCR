import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { authService } from '../services/authService';

const LoginView: React.FC = () => {
  const { login, register, continueAsGuest } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Forgot password state
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'email' | 'code'>('email');
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'register') {
      if (!email.trim() || !password) {
        setError('Заполните почту и пароль');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError('Некорректный формат электронной почты');
        return;
      }
    } else {
      if (!email.trim() || !password) {
        setError('Заполните почту и пароль');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError('Некорректный формат электронной почты');
        return;
      }
    }
    if (password.length < 6) {
      setError('Пароль должен быть не менее 6 символов');
      return;
    }
    setLoading(true);
    try {
      let err: string | null;
      if (mode === 'login') {
        err = await login(email.trim().toLowerCase(), password);
      } else {
        err = await register(email.trim().toLowerCase(), password);
      }
      if (err) setError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleRequestCode = async () => {
    setResetError('');
    if (!resetEmail.trim()) {
      setResetError('Введите электронную почту');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail.trim())) {
      setResetError('Некорректный формат почты');
      return;
    }
    setResetLoading(true);
    try {
      const result = await authService.forgotPassword(resetEmail.trim().toLowerCase());
      if (result.success) {
        setResetStep('code');
        setResetSuccess(
          result.sent
            ? 'Код отправлен на вашу почту. Проверьте входящие и введите его ниже (действует 10 минут).'
            : result.code
              ? `Код восстановления: ${result.code}. Введите его ниже (действует 10 минут).`
              : 'Введите код и новый пароль.'
        );
      } else {
        setResetError(result.error || 'Ошибка');
      }
    } finally {
      setResetLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setResetError('');
    if (!resetCode.trim() || !newPassword) {
      setResetError('Введите код и новый пароль');
      return;
    }
    if (newPassword.length < 6) {
      setResetError('Пароль должен быть не менее 6 символов');
      return;
    }
    setResetLoading(true);
    try {
      const result = await authService.resetPassword(
        resetEmail.trim().toLowerCase(),
        resetCode.trim(),
        newPassword
      );
      if (result.success) {
        setResetSuccess('Пароль успешно изменён. Войдите с новым паролем.');
        setTimeout(() => {
          setShowForgotPassword(false);
          setResetStep('email');
          setResetEmail('');
          setResetCode('');
          setNewPassword('');
          setResetSuccess('');
        }, 2500);
      } else {
        setResetError(result.error || 'Ошибка');
      }
    } finally {
      setResetLoading(false);
    }
  };

  const closeForgotPassword = () => {
    setShowForgotPassword(false);
    setResetStep('email');
    setResetEmail('');
    setResetCode('');
    setNewPassword('');
    setResetError('');
    setResetSuccess('');
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="bg-slate-800 rounded-2xl border border-slate-700 shadow-2xl overflow-hidden">
          <div className="bg-indigo-600 px-8 py-6 text-center">
            <div className="w-14 h-14 bg-white/20 rounded-xl flex items-center justify-center mx-auto mb-4">
              <i className="fas fa-microchip text-2xl text-white"></i>
            </div>
            <h1 className="text-2xl font-bold text-white">VisionOCR Hub</h1>
            <p className="text-indigo-200 text-sm mt-1">Авторизация</p>
          </div>

          <div className="p-8">
            {showForgotPassword ? (
              <div className="space-y-4">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-lg font-bold">Восстановление пароля</h3>
                  <button
                    type="button"
                    onClick={closeForgotPassword}
                    className="text-slate-400 hover:text-white transition-colors"
                  >
                    <i className="fas fa-times"></i>
                  </button>
                </div>
                {resetStep === 'email' ? (
                  <>
                    <div>
                      <label className="block text-sm font-bold text-slate-400 mb-2">Электронная почта</label>
                      <input
                        type="email"
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none"
                        placeholder="user@example.com"
                        disabled={resetLoading}
                      />
                    </div>
                    {resetError && (
                      <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                        {resetError}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleRequestCode}
                      disabled={resetLoading}
                      className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2"
                    >
                      {resetLoading ? (
                        <><i className="fas fa-spinner fa-spin"></i> Загрузка...</>
                      ) : (
                        'Получить код'
                      )}
                    </button>
                  </>
                ) : (
                  <>
                    {resetSuccess && (
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm">
                        {resetSuccess}
                      </div>
                    )}
                    <div>
                      <label className="block text-sm font-bold text-slate-400 mb-2">Код из сообщения</label>
                      <input
                        type="text"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none font-mono"
                        placeholder="123456"
                        maxLength={6}
                        disabled={resetLoading}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-slate-400 mb-2">Новый пароль</label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none"
                        placeholder="••••••••"
                        minLength={6}
                        disabled={resetLoading}
                      />
                    </div>
                    {resetError && (
                      <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                        {resetError}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleResetPassword}
                      disabled={resetLoading}
                      className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2"
                    >
                      {resetLoading ? (
                        <><i className="fas fa-spinner fa-spin"></i> Загрузка...</>
                      ) : (
                        'Изменить пароль'
                      )}
                    </button>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="flex gap-2 mb-6 rounded-xl bg-slate-900 p-1">
                  <button
                    type="button"
                    onClick={() => { setMode('login'); setError(''); }}
                    className={`flex-1 py-2.5 rounded-lg font-bold text-sm transition-all ${
                      mode === 'login' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Вход
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMode('register'); setError(''); }}
                    className={`flex-1 py-2.5 rounded-lg font-bold text-sm transition-all ${
                      mode === 'register' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Регистрация
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-400 mb-2">Электронная почта</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none"
                      placeholder="user@example.com"
                      autoComplete="email"
                      disabled={loading}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-bold text-slate-400 mb-2">Пароль</label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-slate-100 focus:ring-2 focus:ring-indigo-500 outline-none"
                      placeholder="••••••••"
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      minLength={6}
                      disabled={loading}
                    />
                  </div>

                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => setShowForgotPassword(true)}
                      className="text-xs text-slate-500 hover:text-indigo-400 transition-colors"
                    >
                      Забыли пароль?
                    </button>
                  )}

                  {error && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                      {error}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <i className="fas fa-spinner fa-spin"></i>
                        Загрузка...
                      </>
                    ) : mode === 'login' ? (
                      'Войти'
                    ) : (
                      'Зарегистрироваться'
                    )}
                  </button>
                </form>

                <div className="mt-6 pt-6 border-t border-slate-700">
                  <button
                    type="button"
                    onClick={continueAsGuest}
                    className="w-full py-3 text-slate-400 hover:text-indigo-400 font-medium text-sm transition-colors"
                  >
                    Продолжить без входа (гостевой режим)
                  </button>
                  <p className="text-xs text-slate-500 text-center mt-2">
                    В гостевом режиме данные сохраняются только локально
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginView;
