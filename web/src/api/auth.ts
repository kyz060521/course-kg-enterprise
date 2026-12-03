import { http, refreshSessionRequest, rawHttp, setAccessToken } from './http';
import type { User } from '@/types';

export interface SessionResult {
  user: User;
  accessToken: string;
  accessExpiresIn: number;
}

export const authApi = {
  async login(email: string, password: string): Promise<SessionResult> {
    const { data } = await http.post<SessionResult>('/auth/login', { email, password });
    setAccessToken(data.accessToken);
    return data;
  },
  refresh: refreshSessionRequest,
  async me(): Promise<User> {
    const { data } = await http.get<{ user: User }>('/auth/me');
    return data.user;
  },
  async logout(): Promise<void> {
    try {
      await rawHttp.post('/auth/logout');
    } finally {
      setAccessToken(null);
    }
  },
};
