import { http } from './http';
import type { GraphData, GraphNode } from '@/types';

export interface GraphParams {
  courseId?: string;
  status?: 'all' | 'pending' | 'approved' | 'rejected';
  nodeTypes?: string[];
  relationTypes?: string[];
  limit?: number;
}

export const graphApi = {
  async get(params: GraphParams): Promise<GraphData> {
    const { data } = await http.get('/graph', {
      params: {
        ...params,
        nodeTypes: params.nodeTypes?.length ? params.nodeTypes.join(',') : undefined,
        relationTypes: params.relationTypes?.length ? params.relationTypes.join(',') : undefined,
      },
    });
    return data;
  },
  async search(q: string, limit = 10): Promise<GraphNode[]> {
    const { data } = await http.get('/graph/search', { params: { q, limit } });
    return data.items;
  },
  async stats(): Promise<unknown> {
    const { data } = await http.get('/graph/stats');
    return data;
  },
  async neighbors(id: string, depth = 1): Promise<GraphData> {
    const { data } = await http.get(`/graph/nodes/${id}/neighbors`, { params: { depth } });
    return data;
  },
  async rebuild(): Promise<{ entities: number; relations: number; links: number }> {
    const { data } = await http.post('/graph/rebuild');
    return data;
  },
};
