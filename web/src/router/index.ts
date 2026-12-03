import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import type { Role } from '@/types';

const routes = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录', public: true },
  },
  {
    path: '/',
    component: () => import('@/layouts/AppLayout.vue'),
    children: [
      {
        path: '',
        name: 'dashboard',
        component: () => import('@/views/DashboardView.vue'),
        meta: { title: '运营驾驶舱', subtitle: '课程图谱资产与问答运营总览' },
      },
      {
        path: 'graph',
        name: 'graph',
        component: () => import('@/views/GraphView.vue'),
        meta: { title: '图谱探索', subtitle: '按课程、状态与本体类型检索知识网络' },
      },
      {
        path: 'courses',
        name: 'courses',
        component: () => import('@/views/CoursesView.vue'),
        meta: { title: '课程管理', subtitle: '课程元数据、分块语料与知识抽取' },
      },
      {
        path: 'review',
        name: 'review',
        component: () => import('@/views/ReviewView.vue'),
        meta: { title: '实体审核', subtitle: '候选实体与关系的质量门禁' },
      },
      {
        path: 'imports',
        name: 'imports',
        component: () => import('@/views/ImportView.vue'),
        meta: { title: '导入中心', subtitle: '语料入库、抽取任务与失败重试' },
      },
      {
        path: 'qa',
        name: 'qa',
        component: () => import('@/views/QaView.vue'),
        meta: { title: '智能问答', subtitle: '带课程引用与图谱事实的可溯源问答' },
      },
      {
        path: 'audit',
        name: 'audit',
        component: () => import('@/views/AuditView.vue'),
        meta: { title: '审计日志', subtitle: '关键操作留痕与合规追溯', roles: ['admin'] satisfies Role[] },
      },
      {
        path: 'users',
        name: 'users',
        component: () => import('@/views/UsersView.vue'),
        meta: { title: '用户管理', subtitle: '账号、角色与最小权限治理', roles: ['admin'] satisfies Role[] },
      },
      {
        path: 'system',
        name: 'system',
        component: () => import('@/views/SystemView.vue'),
        meta: { title: '系统运维', subtitle: '依赖健康、图谱投影与检索索引', roles: ['admin'] satisfies Role[] },
      },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!auth.initialized) await auth.bootstrap();

  if (to.meta.public) {
    if (auth.isAuthenticated && to.path === '/login') return { path: '/' };
    return true;
  }
  if (!auth.isAuthenticated) {
    return { path: '/login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} };
  }
  const roles = to.meta.roles as Role[] | undefined;
  if (roles && !roles.includes(auth.user!.role)) return { path: '/' };
  return true;
});

export default router;
