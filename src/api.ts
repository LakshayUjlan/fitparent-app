import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { API_URL } from './config';

const BASE_URL = API_URL;
const TOKEN_KEY = 'fitparent_token';
const REFRESH_KEY = 'fitparent_refresh';

let TOKEN: string | null = null;
let REFRESH_TOKEN: string | null = null;

const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 45000, // AI calls can take a while; never hang forever
});

api.interceptors.request.use(async (config) => {
  await tokensReady; // don't fire requests before saved tokens are read
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// --- refresh handling ---
let isRefreshing = false;
let refreshQueue: Array<(token: string | null) => void> = [];

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        // queue this request until refresh finishes
        return new Promise((resolve, reject) => {
          refreshQueue.push((newToken) => {
            if (newToken) {
              originalRequest.headers.Authorization = `Bearer ${newToken}`;
              resolve(api(originalRequest));
            } else {
              reject(error);
            }
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = getRefreshToken();
        if (!refreshToken) throw new Error('No refresh token');

        const res = await axios.post(`${BASE_URL}/users/token/refresh/`, {
          refresh: refreshToken,
        });

        const newAccess = res.data.access;
        setToken(newAccess);

        refreshQueue.forEach((cb) => cb(newAccess));
        refreshQueue = [];

        originalRequest.headers.Authorization = `Bearer ${newAccess}`;
        return api(originalRequest);
      } catch (refreshError) {
        refreshQueue.forEach((cb) => cb(null));
        refreshQueue = [];
        logout();
        // optionally: redirect to login screen here
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

// Tokens live in memory for synchronous access and in AsyncStorage so they
// survive app restarts. (localStorage only exists on web, so on a phone the
// old code lost the login every time the app reloaded.)
export const setToken = (token: string) => {
  TOKEN = token;
  AsyncStorage.setItem(TOKEN_KEY, token).catch(() => {});
};

export const getToken = () => TOKEN;

export const setRefreshToken = (token: string) => {
  REFRESH_TOKEN = token;
  AsyncStorage.setItem(REFRESH_KEY, token).catch(() => {});
};

export const getRefreshToken = () => REFRESH_TOKEN;

const loadTokens = async () => {
  try {
    const [[, t], [, r]] = await AsyncStorage.multiGet([TOKEN_KEY, REFRESH_KEY]);
    // don't clobber a token set by a login that finished first
    TOKEN = TOKEN ?? t;
    REFRESH_TOKEN = REFRESH_TOKEN ?? r;
  } catch (e) {}
  return TOKEN;
};

/** Resolves (with the access token or null) once saved tokens are loaded. */
export const tokensReady: Promise<string | null> = loadTokens();

export const logout = async () => {
  TOKEN = null;
  REFRESH_TOKEN = null;
  try {
    await AsyncStorage.multiRemove([TOKEN_KEY, REFRESH_KEY]);
  } catch (e) {}
};

/** Upload a photo (camera/gallery URI) for equipment detection. */
export const scanEquipment = async (uri: string) => {
  const formData = new FormData();
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    // Web: the picker gives a blob:/data: URI that must be sent as a real Blob
    const blob = await (await fetch(uri)).blob();
    formData.append('image', blob, 'scan.jpg');
  } else {
    formData.append('image', { uri, type: 'image/jpeg', name: 'scan.jpg' } as any);
  }
  return api.post('/workouts/scan-equipment/', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 90000,
  });
};

// Auth

export const getProgressSummary = () => api.get('/health/progress-summary/');
export const register = (data: object) => api.post('/users/register/', data);
export const login = (username: string, password: string) =>
  api.post('/users/login/', { username, password });
export const getProfile = () => api.get('/users/profile/');
export const updateProfile = (data: object) => api.patch('/users/profile/', data);

// Workouts
export const getPrograms = () => api.get('/workouts/programs/');
export const startSession = (program_id: number | null = null) =>
  api.post('/workouts/session/start/', { program_id });
export const completeSession = (session_id: number) =>
  api.post(`/workouts/session/${session_id}/complete/`);
export const logExercises = (logs: object[]) =>
  api.post('/workouts/session/log-exercise/', logs);

// Health
export const logPain = (data: object) => api.post('/health/pain/log/', data);
export const getPainHistory = () => api.get('/health/pain/history/');
export const logRecovery = (data: object) => api.post('/health/recovery/log/', data);

// Coach
export const getCoachMessage = (message: string) => api.post('/coach/message/', { message });
export const smartCoach = (message: string) => api.post('/coach/smart/', { message });

export const completeRegistration = async (data: {
  username: string;
  password: string;
  [key: string]: any;
}) => {
  // Register user
  await register(data);

  // Login immediately
  const res = await login(data.username, data.password);

  // Store JWT tokens
  setToken(res.data.access);
  setRefreshToken(res.data.refresh);

  return res.data.user;
};
export default api;