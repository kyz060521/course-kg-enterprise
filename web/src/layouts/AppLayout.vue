<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark"><el-icon><Share /></el-icon></div>
        <div>
          <div class="brand-title">Course KG</div>
          <div class="brand-sub">课程知识图谱平台</div>
        </div>
      </div>

      <div v-for="group in visibleGroups" :key="group.label" class="nav-group">
        <div class="nav-group-label">{{ group.label }}</div>
        <router-link
          v-for="item in group.items"
          :key="item.path"
          :to="item.path"
          class="nav-item"
          :class="{ active: isActive(item.path) }"
        >
          <el-icon><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
        </router-link>
      </div>

      <div class="sidebar-footer">
        <div><strong>v1.0.0</strong> · Enterprise</div>
        <div>PostgreSQL + Neo4j</div>
      </div>
    </aside>

    <div class="main-column">
      <header class="topbar">
        <div class="topbar-left">
          <div class="topbar-title">{{ pageTitle }}</div>
          <div class="topbar-crumb">Course KG / {{ pageTitle }} · {{ pageSubtitle }}</div>
        </div>
        <div class="topbar-actions">
          <span class="env-pill"><span class="env-dot"></span>演示环境 · Mock Provider</span>
          <el-dropdown trigger="click" @command="onUserCommand">
            <div class="user-chip">
              <div class="avatar">{{ initials }}</div>
              <div>
                <div class="user-name">{{ auth.user?.name || auth.user?.email }}</div>
                <div class="user-role">{{ roleLabel }}</div>
              </div>
              <el-icon style="font-size: 12px; color: #94a3b8"><ArrowDown /></el-icon>
            </div>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item disabled>{{ auth.user?.email }}</el-dropdown-item>
                <el-dropdown-item divided command="logout">退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <main>
        <router-view />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '@/stores/auth';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const pageTitle = computed(() => (route.meta.title as string) || '工作台');
const pageSubtitle = computed(() => (route.meta.subtitle as string) || '');
const roleLabel = computed(() => ({ admin: '超级管理员', editor: '知识编辑', viewer: '只读成员' })[auth.user?.role ?? 'viewer']);
const initials = computed(() => {
  const source = auth.user?.name || auth.user?.email || 'U';
  return source.slice(0, 1).toUpperCase();
});

const allGroups = [
  {
    label: '工作台',
    roles: ['admin', 'editor', 'viewer'],
    items: [{ path: '/', label: '运营驾驶舱', icon: 'DataBoard' }],
  },
  {
    label: '知识与图谱',
    roles: ['admin', 'editor', 'viewer'],
    items: [
      { path: '/graph', label: '图谱探索', icon: 'Share' },
      { path: '/courses', label: '课程管理', icon: 'Reading' },
      { path: '/review', label: '实体审核', icon: 'CircleCheck' },
    ],
  },
  {
    label: '数据运营',
    roles: ['admin', 'editor'],
    items: [
      { path: '/imports', label: '导入中心', icon: 'UploadFilled' },
    ],
  },
  {
    label: '智能服务',
    roles: ['admin', 'editor', 'viewer'],
    items: [{ path: '/qa', label: '智能问答', icon: 'ChatDotRound' }],
  },
  {
    label: '治理与系统',
    roles: ['admin'],
    items: [
      { path: '/audit', label: '审计日志', icon: 'Document' },
      { path: '/users', label: '用户管理', icon: 'User' },
      { path: '/system', label: '系统运维', icon: 'Monitor' },
    ],
  },
];

const visibleGroups = computed(() =>
  allGroups
    .filter((group) => group.roles.includes(auth.user?.role ?? 'viewer'))
    .map((group) => ({ label: group.label, items: group.items })),
);

function isActive(path: string) {
  return path === '/' ? route.path === '/' : route.path.startsWith(path);
}

async function onUserCommand(command: string) {
  if (command !== 'logout') return;
  await auth.logout();
  ElMessage.success('已安全退出');
  router.replace('/login');
}

function onUnauthorized() {
  auth.clear();
  router.replace({ path: '/login', query: { redirect: route.fullPath } });
}

onMounted(() => window.addEventListener('course-kg:unauthorized', onUnauthorized));
onBeforeUnmount(() => window.removeEventListener('course-kg:unauthorized', onUnauthorized));
</script>
