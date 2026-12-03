import { http } from './http';
import type { ImportJob, Paginated } from '@/types';

export const importsApi = {
  async uploadCorpus(payload: {
    file: File;
    courseTitle?: string;
    courseCode?: string;
    courseDescription?: string;
  }): Promise<ImportJob> {
    const form = new FormData();
    form.append('file', payload.file);
    if (payload.courseTitle) form.append('courseTitle', payload.courseTitle);
    if (payload.courseCode) form.append('courseCode', payload.courseCode);
    if (payload.courseDescription) form.append('courseDescription', payload.courseDescription);
    const { data } = await http.post('/imports/corpus', form, {
      timeout: 120_000,
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },
  async createExtraction(courseId?: string | null): Promise<ImportJob> {
    const { data } = await http.post('/imports/extractions', { courseId: courseId ?? null });
    return data;
  },
  async jobs(params: {
    page?: number;
    pageSize?: number;
    status?: string;
    type?: string;
  }): Promise<Paginated<ImportJob>> {
    const { data } = await http.get('/imports/jobs', { params });
    return data;
  },
  async job(id: string): Promise<ImportJob> {
    const { data } = await http.get(`/imports/jobs/${id}`);
    return data;
  },
  async retry(id: string): Promise<ImportJob> {
    const { data } = await http.post(`/imports/jobs/${id}/retry`);
    return data;
  },
};
