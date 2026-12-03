import { http } from './http';
import type { Entity, EntityDetail, Paginated, Relation, ReviewStatus } from '@/types';

export interface EntityListParams {
  page?: number;
  pageSize?: number;
  status?: ReviewStatus;
  type?: string;
  q?: string;
  courseId?: string;
}

export interface RelationListParams {
  page?: number;
  pageSize?: number;
  status?: ReviewStatus;
  type?: string;
  q?: string;
  courseId?: string;
}

export const knowledgeApi = {
  async entities(params: EntityListParams): Promise<Paginated<Entity>> {
    const { data } = await http.get('/entities', { params });
    return data;
  },
  async entity(id: string): Promise<EntityDetail> {
    const { data } = await http.get(`/entities/${id}`);
    return data;
  },
  async createEntity(payload: {
    name: string;
    type: string;
    description?: string;
    courseId?: string;
  }): Promise<Entity> {
    const { data } = await http.post('/entities', payload);
    return data;
  },
  async updateEntity(id: string, payload: Partial<Pick<Entity, 'name' | 'type' | 'description' | 'status'>>): Promise<Entity> {
    const { data } = await http.patch(`/entities/${id}`, payload);
    return data;
  },
  async deleteEntity(id: string): Promise<void> {
    await http.delete(`/entities/${id}`);
  },
  async reviewEntities(ids: string[], status: ReviewStatus): Promise<{ updated: number; status: string }> {
    const { data } = await http.post('/entities/review', { ids, status });
    return data;
  },
  async relations(params: RelationListParams): Promise<Paginated<Relation>> {
    const { data } = await http.get('/relations', { params });
    return data;
  },
  async createRelation(payload: {
    sourceEntityId: string;
    targetEntityId: string;
    type: string;
    confidence?: number;
    courseIds?: string[];
  }): Promise<Relation> {
    const { data } = await http.post('/relations', payload);
    return data;
  },
  async reviewRelations(ids: string[], status: ReviewStatus): Promise<{ updated: number; status: string }> {
    const { data } = await http.post('/relations/review', { ids, status });
    return data;
  },
};
