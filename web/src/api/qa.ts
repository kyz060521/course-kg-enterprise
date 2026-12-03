import { http } from './http';
import type { Paginated, QaAnswer, QaHistoryItem } from '@/types';

export const qaApi = {
  async ask(payload: { question: string; courseId?: string | null; topK?: number }): Promise<QaAnswer> {
    const { data } = await http.post('/qa/ask', payload);
    return data;
  },
  async history(params: { page?: number; pageSize?: number; q?: string }): Promise<Paginated<QaHistoryItem>> {
    const { data } = await http.get('/qa/history', { params });
    return data;
  },
};
