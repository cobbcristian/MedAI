import React, { createContext, useContext, useReducer, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { getApiErrorMessage } from '../services/api';
import { resolveActiveTier, tierDisplayName } from '../data/memberships';

const AuthContext = createContext();

export { AuthContext };

function sessionUserIdFromToken(token) {
  if (!token || String(token).split('.').length < 2) return null;
  try {
    const payload = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = payload + '='.repeat((4 - (payload.length % 4)) % 4);
    const decoded = JSON.parse(atob(padded));
    return decoded && decoded.sub ? String(decoded.sub) : null;
  } catch (e) {
    return null;
  }
}

function clearStoredSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('medaiNativeUser');
  localStorage.removeItem('medaiMembershipTier');
  localStorage.removeItem('medaiApiUrl');
}

/** Keep a paid tier from the account. Everyone else who is signed in is on Free. */
function withMembership(user) {
  if (!user || typeof user !== 'object') return user;
  const role = String(user.role || 'patient').toLowerCase();
  if (role === 'doctor' || role === 'admin') return user;
  const tier = resolveActiveTier(user);
  return { ...user, membershipTier: tier, membershipName: tierDisplayName(tier) };
}

function readNativeSession() {
  try {
    const token = localStorage.getItem('token');
    const raw = localStorage.getItem('medaiNativeUser');
    if (!token || !raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      user: withMembership(parsed),
      token,
      refreshToken: localStorage.getItem('refreshToken'),
    };
  } catch (e) {
    return null;
  }
}

const nativeSession = typeof window !== 'undefined' ? readNativeSession() : null;

const initialState = nativeSession
  ? {
      user: nativeSession.user,
      token: nativeSession.token,
      refreshToken: nativeSession.refreshToken,
      isAuthenticated: true,
      loading: false,
    }
  : {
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
        // localStorage is updated before a refreshed request is replayed.
        // state.token is still the rejected token until React renders again.
        const storedToken = localStorage.getItem('token');
        if (storedToken) {
          config.headers.Authorization = `Bearer ${storedToken}`;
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

        const requestPath = String(originalRequest?.url || '');
        const refreshing = requestPath.includes('/api/auth/refresh');
        const signingIn = requestPath.includes('/api/auth/login') || requestPath.includes('/api/auth/register');
        if (signingIn) {
          return Promise.reject(error);
        }
        if (error.response?.status === 401 && refreshing) {
          dispatch({ type: 'LOGOUT' });
          clearStoredSession();
          navigate('/login');
          return Promise.reject(error);
        }

        if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
          originalRequest._retry = true;

          const storedRefresh = localStorage.getItem('refreshToken') || state.refreshToken;
          if (!storedRefresh) {
            dispatch({ type: 'LOGOUT' });
            clearStoredSession();
            navigate('/login');
            return Promise.reject(error);
          }

          let accessToken;
          let refreshToken;
          try {
            const response = await api.post('/api/auth/refresh', {
              refreshToken: storedRefresh,
            });
            accessToken = response.data?.accessToken;
            refreshToken = response.data?.refreshToken;
          } catch (refreshError) {
            // Only a rejected refresh credential signs the member out.
            // A 422 from the replayed call, or a timeout or 5xx, leaves the session.
            if (refreshError?.response?.status === 401) {
              dispatch({ type: 'LOGOUT' });
              clearStoredSession();
              navigate('/login');
            }
            return Promise.reject(refreshError);
          }

          if (!accessToken) {
            return Promise.reject(error);
          }

          dispatch({
            type: 'REFRESH_TOKEN',
            payload: { accessToken, refreshToken },
          });

          localStorage.setItem('token', accessToken);
          if (refreshToken) localStorage.setItem('refreshToken', refreshToken);
          originalRequest.headers = originalRequest.headers || {};
          originalRequest.headers.Authorization = `Bearer ${accessToken}`;

          return api(originalRequest);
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
          const member = withMembership(response.data.user || {});
          dispatch({
            type: 'LOGIN_SUCCESS',
            payload: {
              user: member,
              accessToken: localStorage.getItem('token') || storedToken,
              refreshToken: localStorage.getItem('refreshToken') || storedRefresh,
            },
          });
        } else {
          dispatch({ type: 'SET_LOADING', payload: false });
        }
      } catch (error) {
        if (error?.response?.status === 401) {
          dispatch({ type: 'LOGOUT' });
          clearStoredSession();
          return;
        }
        const kept = readNativeSession();
        if (kept) {
          dispatch({
            type: 'LOGIN_SUCCESS',
            payload: {
              user: kept.user,
              accessToken: kept.token,
              refreshToken: kept.refreshToken,
            },
          });
          return;
        }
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
      const { accessToken, refreshToken } = response.data;
      const user = withMembership(response.data.user);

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
      const { accessToken, refreshToken } = response.data;
      const user = withMembership(response.data.user);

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
    clearStoredSession();
    postToNative({ type: 'LOGOUT' });
    navigate('/');
  };

  const deleteAccount = async (password) => {
    try {
      const payload = { confirm: true };
      if (password) payload.password = password;
      await api.delete('/api/auth/account', { data: payload });
      dispatch({ type: 'LOGOUT' });
      clearStoredSession();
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
    const startedUserId = sessionUserIdFromToken(localStorage.getItem('token'));
    try {
      const response = await api.post('/api/auth/verify-email', { token });
      const currentUserId = sessionUserIdFromToken(localStorage.getItem('token'));
      const verifiedId = response.data?.user?.id ? String(response.data.user.id) : null;
      if (!startedUserId || !currentUserId || currentUserId !== startedUserId) {
        return { success: true, data: response.data, stale: true };
      }
      if (verifiedId && verifiedId !== currentUserId) {
        return { success: false, error: 'This verification link belongs to a different account.' };
      }
      const verifiedUser = withMembership({
        ...(response.data?.user || {}),
        emailVerified: true,
      });
      dispatch({ type: 'UPDATE_USER', payload: verifiedUser });
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: getApiErrorMessage(error) || 'Email verification failed' };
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