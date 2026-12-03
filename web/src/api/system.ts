import { http } from './http';
import type { DashboardData, HealthDetail, Ontology } from '@/types';

export const systemApi = {
  async dashboard(): Promise<DashboardData> {
    const { data } = await http.get('/system/dashboard');
    return data;
  },
  async ontology(): Promise<Ontology> {
    const { data } = await http.get('/system/ontology');
    return data;
  },
  async health(): Promise<HealthDetail> {
    const { data } = await http.get('/system/health');
    return data;
  },
  async retrieval(): Promise<{ documents: number; terms: number; builtAt: string }> {
    const { data } = await http.get('/system/retrieval');
    return data;
  },
};
