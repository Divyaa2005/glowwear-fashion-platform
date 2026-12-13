import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { activateGuestMode, deactivateGuestMode } from '../services/guestStore';

const AuthContext = createContext(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isGuest, setIsGuest] = useState(() => localStorage.getItem('glowwear_guest_mode') === 'true' && !localStorage.getItem('glowwear_token'));
  const [loading, setLoading] = useState(true);

  const checkAuth = useCallback(async () => {
    const token = localStorage.getItem('glowwear_token');
    if (!token) {
      setUser(null);
      setIsGuest(localStorage.getItem('glowwear_guest_mode') === 'true');
      setLoading(false);
      return;
    }

    try {
      const data = await api.getMe();
      if (data.success && data.user) {
        deactivateGuestMode();
        setIsGuest(false);
        setUser(data.user);
      } else {
        localStorage.removeItem('glowwear_token');
        setUser(null);
      }
    } catch (err) {
      localStorage.removeItem('glowwear_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    const handleUnauthorized = () => {
      localStorage.removeItem('glowwear_token');
      setUser(null);
      setLoading(false);
    };
    window.addEventListener('glowwear:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('glowwear:unauthorized', handleUnauthorized);
  }, []);

  const enterGuestMode = useCallback(() => {
    activateGuestMode();
    setIsGuest(true);
  }, []);

  const exitGuestMode = useCallback(() => {
    deactivateGuestMode();
    setIsGuest(false);
  }, []);

  const login = async (email, password) => {
    const res = await api.login(email, password);
    if (res.token) {
      deactivateGuestMode();
      setIsGuest(false);
      localStorage.setItem('glowwear_token', res.token);
      setUser(res.user);
    }
    return res;
  };

  const register = async (name, email, password) => {
    const res = await api.register(name, email, password);
    if (res.token) {
      deactivateGuestMode();
      setIsGuest(false);
      localStorage.setItem('glowwear_token', res.token);
      setUser(res.user);
    }
    return res;
  };

  const logout = () => {
    localStorage.removeItem('glowwear_token');
    deactivateGuestMode();
    setIsGuest(false);
    setUser(null);
  };

  const updateProfile = async (profileData) => {
    const res = await api.updateProfile(profileData);
    if (res.user) {
      setUser(res.user);
    }
    return res;
  };

  const changePassword = async (currentPassword, newPassword) => {
    return await api.changePassword(currentPassword, newPassword);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isGuest,
        loading,
        login,
        register,
        signup: register, // alias for backwards compatibility
        logout,
        enterGuestMode,
        exitGuestMode,
        updateProfile,
        changePassword,
        refreshUser: checkAuth
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export default AuthContext;