import { http } from './http';
import type { AuditLog, Paginated, Role, User } from '@/types';

export const adminApi = {
  async users(params: { page?: number; pageSize?: number; q?: string; role?: string; status?: string }): Promise<Paginated<User>> {
    const { data } = await http.get('/admin/users', { params });
    return data;
  },
  async createUser(payload: { email: string; password: string; name?: string; role: Role }): Promise<User> {
    const { data } = await http.post('/admin/users', payload);
    return data;
  },
  async updateUser(
    id: string,
    payload: { name?: string; role?: Role; status?: 'active' | 'disabled'; password?: string },
  ): Promise<User> {
    const { data } = await http.patch(`/admin/users/${id}`, payload);
    return data;
  },
  async auditLogs(params: { page?: number; pageSize?: number; action?: string }): Promise<Paginated<AuditLog>> {
    const { data } = await http.get('/admin/audit-logs', { params });
    return data;
  },
};
