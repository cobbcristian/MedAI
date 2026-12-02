import React, { createContext, useContext, useReducer, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { getApiErrorMessage } from '../services/api';

const AuthContext = createContext();

export { AuthContext };

const initialState = {
  user: null,
  token: localStorage.getItem('token'),
  refreshToken: localStorage.getItem('refreshToken'),
  isAuthenticated: false,
  loading: true,
};

const authReducer = (state, action) => {
  switch (action.type) {
    case 'LOGIN_SUCCESS':
      return {
        ...state,
        user: action.payload.user,
        token: action.payload.accessToken,
        refreshToken: action.payload.refreshToken,
        isAuthenticated: true,
        loading: false,
      };
    case 'LOGOUT':
      return {
        ...state,
        user: null,
        token: null,
        refreshToken: null,
        isAuthenticated: false,
        loading: false,
      };
    case 'UPDATE_USER':
      return {
        ...state,
        user: action.payload,
      };
    case 'SET_LOADING':
      return {
        ...state,
        loading: action.payload,
      };
    case 'REFRESH_TOKEN':
      return {
        ...state,
        token: action.payload.accessToken,
        refreshToken: action.payload.refreshToken,
      };
    case 'SET_DEMO_MODE':
      return {
        ...state,
        user: action.payload,
        isAuthenticated: true,
        loading: false,
      };
    default:
      return state;
  }
};

export const AuthProvider = ({ children }) => {
  const [state, dispatch] = useReducer(authReducer, initialState);
  const navigate = useNavigate();

  // Set up axios interceptor for token management
  useEffect(() => {
    const requestInterceptor = api.interceptors.request.use(
      (config) => {
        if (state.token) {
          config.headers.Authorization = `Bearer ${state.token}`;
        }
        return config;
      },
      (error) => {
        return Promise.reject(error);
      }
    );

    const responseInterceptor = api.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;

        if (error.response?.status === 401 && !originalRequest._retry) {
          originalRequest._retry = true;

          try {
            const response = await api.post('/api/auth/refresh', {
              refreshToken: state.refreshToken,
            });

            const { accessToken, refreshToken } = response.data;
            
            dispatch({
              type: 'REFRESH_TOKEN',
              payload: { accessToken, refreshToken },
            });

            localStorage.setItem('token', accessToken);
            localStorage.setItem('refreshToken', refreshToken);

            return api(originalRequest);
          } catch (refreshError) {
            dispatch({ type: 'LOGOUT' });
            localStorage.removeItem('token');
            localStorage.removeItem('refreshToken');
            navigate('/login');
            return Promise.reject(refreshError);
          }
        }

        return Promise.reject(error);
      }
    );

    return () => {
      api.interceptors.request.eject(requestInterceptor);
      api.interceptors.response.eject(responseInterceptor);
    };
  }, [state.token, state.refreshToken, navigate]);

  // Check authentication status on mount & sync with native WebView token injection
  useEffect(() => {
    const syncNativeOrStoredAuth = async () => {
      try {
        const storedToken = localStorage.getItem('token');
        const storedRefresh = localStorage.getItem('refreshToken');
        if (storedToken) {
          const response = await api.get('/api/auth/me', {
            headers: { Authorization: `Bearer ${storedToken}` },
          });
          dispatch({
            type: 'LOGIN_SUCCESS',
            payload: {
              user: response.data.user,
              accessToken: storedToken,
              refreshToken: storedRefresh,
            },
          });
        } else {
          dispatch({ type: 'SET_LOADING', payload: false });
        }
      } catch (error) {
        console.error('Auth check failed:', error);
        dispatch({ type: 'SET_LOADING', payload: false });
      }
    };

    syncNativeOrStoredAuth();

    const handleNativeAuth = () => {
      syncNativeOrStoredAuth();
    };
    window.addEventListener('medai-native-auth', handleNativeAuth);
    return () => window.removeEventListener('medai-native-auth', handleNativeAuth);
  }, []);

  const postToNative = (payload) => {
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    } catch (e) {
      // ignore outside native WebView
    }
  };

  const login = async (credentials) => {
    try {
      dispatch({ type: 'SET_LOADING', payload: true });
      
      const response = await api.post('/api/auth/login', credentials);
      const { user, accessToken, refreshToken } = response.data;

      dispatch({
        type: 'LOGIN_SUCCESS',
        payload: { user, accessToken, refreshToken },
      });

      localStorage.setItem('token', accessToken);
      localStorage.setItem('refreshToken', refreshToken);
      postToNative({ type: 'AUTH_LOGIN', user, accessToken, refreshToken });

      return { success: true, user };
    } catch (error) {
      console.error('Login failed:', error);
      dispatch({ type: 'SET_LOADING', payload: false });
      return { success: false, error: getApiErrorMessage(error) };
    }
  };

  const register = async (userData) => {
    try {
      dispatch({ type: 'SET_LOADING', payload: true });
      
      const response = await api.post('/api/auth/register', userData);
      const { user, accessToken, refreshToken } = response.data;

      dispatch({
        type: 'LOGIN_SUCCESS',
        payload: { user, accessToken, refreshToken },
      });

      localStorage.setItem('token', accessToken);
      localStorage.setItem('refreshToken', refreshToken);
      postToNative({ type: 'AUTH_LOGIN', user, accessToken, refreshToken });

      return { success: true, user };
    } catch (error) {
      console.error('Registration failed:', error);
      dispatch({ type: 'SET_LOADING', payload: false });
      return { success: false, error: getApiErrorMessage(error) };
    }
  };

  const logout = () => {
    dispatch({ type: 'LOGOUT' });
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    postToNative({ type: 'LOGOUT' });
    navigate('/');
  };

  const deleteAccount = async (password) => {
    try {
      const payload = { confirm: true };
      if (password) payload.password = password;
      await api.delete('/api/auth/account', { data: payload });
      dispatch({ type: 'LOGOUT' });
      localStorage.removeItem('token');
      localStorage.removeItem('refreshToken');
      postToNative({ type: 'ACCOUNT_DELETED' });
      navigate('/');
      return { success: true };
    } catch (error) {
      return { success: false, error: getApiErrorMessage(error) };
    }
  };

  const updateUser = (userData) => {
    dispatch({ type: 'UPDATE_USER', payload: userData });
  };

  const verifyEmail = async (token) => {
    try {
      const response = await api.post('/api/auth/verify-email', { token });
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.message || 'Email verification failed' };
    }
  };

  const forgotPassword = async (email) => {
    try {
      await api.post('/api/auth/forgot-password', { email });
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.message || 'Password reset failed' };
    }
  };

  const changePassword = async (currentPassword, newPassword) => {
    try {
      const response = await api.post('/api/auth/change-password', {
        currentPassword,
        newPassword,
      });
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.message || 'Password change failed' };
    }
  };

  const value = {
    user: state.user,
    token: state.token,
    isAuthenticated: state.isAuthenticated,
    loading: state.loading,
    login,
    register,
    logout,
    deleteAccount,
    updateUser,
    verifyEmail,
    forgotPassword,
    changePassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}; 