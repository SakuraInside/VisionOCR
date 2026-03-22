import React, { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import { authService, AuthUser } from '../services/authService';

const STORAGE_KEY = 'visionocr_auth';

interface AuthContextType {
  user: AuthUser | null;
  isGuest: boolean;
  isAuthenticated: boolean;
  login: (loginOrEmail: string, password: string) => Promise<string | null>;
  register: (email: string, password: string) => Promise<string | null>;
  logout: () => void;
  continueAsGuest: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const s = localStorage.getItem(STORAGE_KEY);
      if (s) {
        const d = JSON.parse(s);
        if (d?.id && (d?.username ?? d?.email)) return { id: d.id, username: d.username ?? d.email, isAdmin: !!d?.isAdmin };
      }
    } catch (_) {}
    return null;
  });
  const [isGuest, setIsGuest] = useState(false);

  useEffect(() => {
    if (user) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, [user]);

  const login = useCallback(async (loginOrEmail: string, password: string): Promise<string | null> => {
    const result = await authService.login(loginOrEmail, password);
    if (result.success && result.user) {
      setUser(result.user);
      setIsGuest(false);
      return null;
    }
    return result.error || 'Ошибка входа';
  }, []);

  const register = useCallback(async (email: string, password: string): Promise<string | null> => {
    const result = await authService.register(email, password);
    if (result.success && result.user) {
      setUser(result.user);
      setIsGuest(false);
      return null;
    }
    return result.error || 'Ошибка регистрации';
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setIsGuest(false);
  }, []);

  const continueAsGuest = useCallback(() => {
    setUser(null);
    setIsGuest(true);
  }, []);

  const isAuthenticated = user !== null || isGuest;

  return (
    <AuthContext.Provider
      value={{
        user,
        isGuest,
        isAuthenticated,
        login,
        register,
        logout,
        continueAsGuest,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
