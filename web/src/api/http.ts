import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';

const API_BASE = '/api/v1';

let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export const http = axios.create({
  baseURL: API_BASE,
  timeout: 30_000,
  withCredentials: true,
});

const rawHttp = axios.create({
  baseURL: API_BASE,
  timeout: 30_000,
  withCredentials: true,
});

http.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

interface RetriableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let refreshInFlight: Promise<string> | null = null;

async function rotateSession(): Promise<string> {
  const { data } = await rawHttp.post('/auth/refresh');
  setAccessToken(data.accessToken);
  return data.accessToken as string;
}

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetriableConfig | undefined;
    const status = error.response?.status;
    const url = config?.url ?? '';
    const canRetry =
      status === 401 &&
      config &&
      !config._retry &&
      !url.includes('/auth/login') &&
      !url.includes('/auth/refresh') &&
      !url.includes('/auth/logout');

    if (canRetry) {
      config._retry = true;
      try {
        refreshInFlight = refreshInFlight ?? rotateSession();
        const token = await refreshInFlight;
        config.headers.Authorization = `Bearer ${token}`;
        return http(config);
      } catch {
        setAccessToken(null);
        window.dispatchEvent(new CustomEvent('course-kg:unauthorized'));
        return Promise.reject(error);
      } finally {
        refreshInFlight = null;
      }
    }
    return Promise.reject(error);
  },
);

export async function refreshSessionRequest(): Promise<{ user: unknown; accessToken: string }> {
  const { data } = await rawHttp.post('/auth/refresh');
  setAccessToken(data.accessToken);
  return data;
}

export function apiError(error: unknown, fallback = '操作失败，请稍后重试'): string {
  if (axios.isAxiosError(error)) {
    const problem = error.response?.data as
      | { detail?: string; title?: string; errors?: Array<{ message?: string }> }
      | undefined;
    if (problem?.errors?.length) {
      return problem.errors.map((item) => item.message).filter(Boolean).join('；') || problem.detail || fallback;
    }
    if (problem?.detail) return problem.detail;
    if (problem?.title) return problem.title;
    if (error.code === 'ECONNABORTED') return '请求超时，请检查后端服务状态';
    if (!error.response) return '无法连接后端服务，请确认 API 已启动';
  }
  return error instanceof Error ? error.message : fallback;
}

export { rawHttp };
