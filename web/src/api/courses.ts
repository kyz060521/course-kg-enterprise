import { http } from './http';
import type { Chunk, Course, ImportJob, Paginated } from '@/types';

export const coursesApi = {
  async list(params: { page?: number; pageSize?: number; q?: string }): Promise<Paginated<Course>> {
    const { data } = await http.get('/courses', { params });
    return data;
  },
  async get(id: string): Promise<Course> {
    const { data } = await http.get(`/courses/${id}`);
    return data;
  },
  async create(payload: { code: string; title: string; description?: string }): Promise<Course> {
    const { data } = await http.post('/courses', payload);
    return data;
  },
  async update(id: string, payload: Partial<Pick<Course, 'code' | 'title' | 'description'>>): Promise<Course> {
    const { data } = await http.patch(`/courses/${id}`, payload);
    return data;
  },
  async remove(id: string): Promise<void> {
    await http.delete(`/courses/${id}`);
  },
  async chunks(
    id: string,
    params: { page?: number; pageSize?: number; q?: string },
  ): Promise<Paginated<Chunk>> {
    const { data } = await http.get(`/courses/${id}/chunks`, { params });
    return data;
  },
  async extract(id: string): Promise<ImportJob> {
    const { data } = await http.post(`/courses/${id}/extractions`);
    return data;
  },
};
