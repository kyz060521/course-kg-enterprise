import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { authApi } from '@/api/auth';
import type { User } from '@/types';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null);
  const initialized = ref(false);
  const busy = ref(false);

  const isAuthenticated = computed(() => Boolean(user.value));
  const isAdmin = computed(() => user.value?.role === 'admin');
  const canEdit = computed(() => ['admin', 'editor'].includes(user.value?.role ?? ''));

  async function bootstrap() {
    if (initialized.value) return;
    busy.value = true;
    try {
      const session = await authApi.refresh();
      user.value = session.user as User;
    } catch {
      user.value = null;
    } finally {
      initialized.value = true;
      busy.value = false;
    }
  }

  async function login(email: string, password: string) {
    busy.value = true;
    try {
      const session = await authApi.login(email, password);
      user.value = session.user;
      initialized.value = true;
    } finally {
      busy.value = false;
    }
  }

  async function logout() {
    await authApi.logout();
    user.value = null;
    initialized.value = true;
  }

  function clear() {
    user.value = null;
  }

  return { user, initialized, busy, isAuthenticated, isAdmin, canEdit, bootstrap, login, logout, clear };
});
