import React, { createContext, useContext, useEffect, useState } from 'react';
import { authApi } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('meditrack_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('meditrack_token')));

  useEffect(() => {
    const token = localStorage.getItem('meditrack_token');
    if (!token) {
      setLoading(false);
      return;
    }
    authApi
      .me()
      .then((res) => {
        setUser(res.data);
        localStorage.setItem('meditrack_user', JSON.stringify(res.data));
      })
      .catch(() => {
        localStorage.removeItem('meditrack_token');
        localStorage.removeItem('meditrack_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const res = await authApi.login({ email, password });
    localStorage.setItem('meditrack_token', res.data.access_token);
    localStorage.setItem('meditrack_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await authApi.register(payload);
    localStorage.setItem('meditrack_token', res.data.access_token);
    localStorage.setItem('meditrack_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore network error on logout
    }
    localStorage.removeItem('meditrack_token');
    localStorage.removeItem('meditrack_user');
    setUser(null);
  };

  const setLanguage = async (lang) => {
    if (!user) return;
    const res = await authApi.updateMe({ preferred_language: lang });
    setUser(res.data);
    localStorage.setItem('meditrack_user', JSON.stringify(res.data));
  };

  const refreshProfile = async () => {
    const res = await authApi.me();
    setUser(res.data);
    localStorage.setItem('meditrack_user', JSON.stringify(res.data));
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, setLanguage, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
