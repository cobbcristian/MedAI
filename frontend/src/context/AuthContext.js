import React, { createContext, useContext, useReducer, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { getApiErrorMessage } from '../services/api';

const AuthContext = createContext();

export { AuthContext };

function clearStoredSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('medaiNativeUser');
  localStorage.removeItem('medaiMembershipTier');
  localStorage.removeItem('medaiApiUrl');
}

function postToNativeBridge(payload) {
  try {
    if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
  } catch (e) {
    // ignore outside native WebView
  }
}

/** Bumped on login/register/logout/401 so in-flight /me results cannot bind to a newer session. */
let authEpoch = 0;

function bumpAuthEpoch() {
  authEpoch += 1;
  return authEpoch;
}

function markSessionInvalid() {
  bumpAuthEpoch();
  try {
    sessionStorage.setItem('medaiSessionInvalid', '1');
  } catch (e) {
    // ignore
  }
}

function clearSessionInvalid() {
  try {
    sessionStorage.removeItem('medaiSessionInvalid');
  } catch (e) {
    // ignore
  }
}

function isSessionInvalid() {
  try {
    return sessionStorage.getItem('medaiSessionInvalid') === '1';
  } catch (e) {
    return false;
  }
}

/** Premier is the member opened from the iOS app, not every website login. */
function withPremier(user) {
  if (!user || typeof user !== 'object') return user;
  const role = String(user.role || 'patient').toLowerCase();
  if (role === 'doctor' || role === 'admin') return user;
  if (!localStorage.getItem('medaiNativeUser')) return user;
  return { ...user, membershipTier: 'premier', membershipName: 'MedAI Premier' };
}

function readNativeSession() {
  try {
    const token = localStorage.getItem('token');
    const raw = localStorage.getItem('medaiNativeUser');
    if (!token || !raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      user: withPremier(parsed),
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
          markSessionInvalid();
          dispatch({ type: 'LOGOUT' });
          clearStoredSession();
          postToNativeBridge({ type: 'LOGOUT' });
          navigate('/login');
          return Promise.reject(error);
        }

        if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
          originalRequest._retry = true;
          const refreshEpoch = authEpoch;

          const storedRefresh = localStorage.getItem('refreshToken') || state.refreshToken;
          if (!storedRefresh) {
            markSessionInvalid();
            dispatch({ type: 'LOGOUT' });
            clearStoredSession();
            postToNativeBridge({ type: 'LOGOUT' });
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
            if (refreshError?.response?.status === 401 && refreshEpoch === authEpoch) {
              markSessionInvalid();
              dispatch({ type: 'LOGOUT' });
              clearStoredSession();
              postToNativeBridge({ type: 'LOGOUT' });
              navigate('/login');
            }
            return Promise.reject(refreshError);
          }

          // Login/logout may have bumped authEpoch while refresh was in flight.
          if (refreshEpoch !== authEpoch || isSessionInvalid()) {
            return Promise.reject(error);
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
      const epoch = authEpoch;
      try {
        // After a rejected /me, ignore reinjected native tokens until a fresh login.
        if (isSessionInvalid()) {
          dispatch({ type: 'LOGOUT' });
          clearStoredSession();
          dispatch({ type: 'SET_LOADING', payload: false });
          return;
        }
        const storedToken = localStorage.getItem('token');
        const storedRefresh = localStorage.getItem('refreshToken');
        if (storedToken) {
          const response = await api.get('/api/auth/me', {
            headers: { Authorization: `Bearer ${storedToken}` },
          });
          // Discard if login/register/logout/401 superseded this sync. Token refresh alone
          // does not bump authEpoch, so a rotated access token is still the same session.
          const tokenNow = localStorage.getItem('token');
          if (epoch !== authEpoch || isSessionInvalid() || !tokenNow) {
            if (isSessionInvalid() || !tokenNow) {
              dispatch({ type: 'LOGOUT' });
              clearStoredSession();
            }
            dispatch({ type: 'SET_LOADING', payload: false });
            return;
          }
          clearSessionInvalid();
          const member = withPremier(response.data.user || {});
          dispatch({
            type: 'LOGIN_SUCCESS',
            payload: {
              user: member,
              accessToken: tokenNow,
              refreshToken: localStorage.getItem('refreshToken') || storedRefresh,
            },
          });
        } else {
          dispatch({ type: 'SET_LOADING', payload: false });
        }
      } catch (error) {
        if (epoch !== authEpoch) {
          dispatch({ type: 'SET_LOADING', payload: false });
          return;
        }
        // Rejected credentials must clear the session — do not trust client storage after 401.
        if (error?.response?.status === 401) {
          markSessionInvalid();
          dispatch({ type: 'LOGOUT' });
          clearStoredSession();
          // Tell the iOS shell to drop the same rejected token so it is not reinjected.
          postToNativeBridge({ type: 'LOGOUT' });
          return;
        }
        // Network / non-auth failures: keep the native Premier injection so the portal
        // is not bounced to login when /me is temporarily unreachable.
        const kept = readNativeSession();
        if (kept && epoch === authEpoch && !isSessionInvalid()) {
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
    postToNativeBridge(payload);
  };

  const login = async (credentials) => {
    try {
      dispatch({ type: 'SET_LOADING', payload: true });
      
      const response = await api.post('/api/auth/login', credentials);
      const { accessToken, refreshToken } = response.data;
      const user = withPremier(response.data.user);
      bumpAuthEpoch();
      clearSessionInvalid();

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
      const user = withPremier(response.data.user);
      bumpAuthEpoch();
      clearSessionInvalid();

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
    bumpAuthEpoch();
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
      bumpAuthEpoch();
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