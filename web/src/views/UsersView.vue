<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">用户管理</div>
        <div class="page-desc">RBAC 三角色模型：管理员负责系统治理，编辑负责知识与导入，只读成员可查询图谱与问答。</div>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
        <el-button type="primary" :icon="Plus" @click="openCreate">新建用户</el-button>
      </div>
    </div>

    <div class="panel">
      <div class="filters">
        <el-input v-model="query" placeholder="搜索姓名或邮箱" clearable :prefix-icon="Search" style="width: 250px" @keyup.enter="load(1)" @clear="load(1)" />
        <el-select v-model="roleFilter" clearable placeholder="全部角色" style="width: 140px" @change="load(1)">
          <el-option label="管理员" value="admin" />
          <el-option label="知识编辑" value="editor" />
          <el-option label="只读成员" value="viewer" />
        </el-select>
        <el-button :icon="Search" @click="load(1)">查询</el-button>
        <div class="spacer"></div>
        <span class="chip gray">共 {{ pagination.total }} 个账号</span>
      </div>

      <el-table v-loading="loading" :data="users" style="width: 100%">
        <el-table-column label="用户" min-width="230">
          <template #default="{ row }">
            <div style="display: flex; align-items: center; gap: 10px">
              <div class="avatar" style="width: 34px; height: 34px">{{ (row.name || row.email).slice(0, 1).toUpperCase() }}</div>
              <div>
                <div style="font-weight: 600">{{ row.name || '未命名' }}</div>
                <div class="muted" style="font-size: 11.5px">{{ row.email }}</div>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="角色" width="130">
          <template #default="{ row }">
            <el-tag :type="roleMeta(row.role).type" effect="light" size="small">{{ roleMeta(row.role).label }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }"><StatusTag :status="row.status" /></template>
        </el-table-column>
        <el-table-column label="权限说明" min-width="260">
          <template #default="{ row }">
            <span class="muted" style="font-size: 12.5px">{{ roleMeta(row.role).desc }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="140" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" @click="openEdit(row)">编辑</el-button>
            <el-tag v-if="row.id === auth.user?.id" size="small" type="info" style="margin-left: 4px">当前</el-tag>
          </template>
        </el-table-column>
        <template #empty><EmptyBlock text="没有匹配的账号" /></template>
      </el-table>

      <div class="table-footer">
        <el-pagination
          v-model:current-page="pagination.page"
          :page-size="pagination.pageSize"
          :total="pagination.total"
          layout="total, prev, pager, next"
          @current-change="load"
        />
      </div>
    </div>

    <el-dialog v-model="dialogVisible" :title="editing ? '编辑用户' : '新建用户'" width="480px" destroy-on-close>
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="form.email" :disabled="Boolean(editing)" placeholder="name@course-kg.local" />
        </el-form-item>
        <el-form-item label="姓名">
          <el-input v-model="form.name" placeholder="显示名称" />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-select v-model="form.role" style="width: 100%">
            <el-option label="管理员" value="admin" />
            <el-option label="知识编辑" value="editor" />
            <el-option label="只读成员" value="viewer" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="editing" label="状态">
          <el-radio-group v-model="form.status">
            <el-radio value="active">启用</el-radio>
            <el-radio value="disabled">停用</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item :label="editing ? '重置密码（留空则不修改）' : '初始密码'" :prop="editing ? '' : 'password'">
          <el-input v-model="form.password" type="password" show-password placeholder="至少 10 位，需包含大小写与数字" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
import { Plus, Refresh, Search } from '@element-plus/icons-vue';
import { adminApi } from '@/api/admin';
import { apiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import StatusTag from '@/components/StatusTag.vue';
import EmptyBlock from '@/components/EmptyBlock.vue';
import type { Role, User } from '@/types';

const auth = useAuthStore();
const users = ref<User[]>([]);
const loading = ref(false);
const query = ref('');
const roleFilter = ref('');
const pagination = reactive({ page: 1, pageSize: 20, total: 0 });
const dialogVisible = ref(false);
const editing = ref<User | null>(null);
const saving = ref(false);
const formRef = ref<FormInstance>();
const form = reactive({
  email: '',
  name: '',
  role: 'viewer' as Role,
  status: 'active' as 'active' | 'disabled',
  password: '',
});
const rules: FormRules = {
  email: [
    { required: true, message: '请输入邮箱', trigger: 'blur' },
    { type: 'email', message: '邮箱格式不正确', trigger: 'blur' },
  ],
  role: [{ required: true, message: '请选择角色', trigger: 'change' }],
  password: [{ required: true, message: '请输入初始密码', trigger: 'blur' }],
};

const ROLE_META = {
  admin: { label: '管理员', type: 'danger' as const, desc: '系统配置、用户与审计、图谱重建、全部知识操作' },
  editor: { label: '知识编辑', type: 'primary' as const, desc: '课程维护、语料导入、知识抽取与实体/关系审核' },
  viewer: { label: '只读成员', type: 'info' as const, desc: '驾驶舱、图谱探索、课程查看与智能问答' },
};

function roleMeta(role: Role) {
  return ROLE_META[role] ?? ROLE_META.viewer;
}

async function load(page = pagination.page) {
  loading.value = true;
  pagination.page = page;
  try {
    const result = await adminApi.users({
      page,
      pageSize: pagination.pageSize,
      q: query.value || undefined,
      role: roleFilter.value || undefined,
    });
    users.value = result.items;
    Object.assign(pagination, result.pagination);
  } catch (error) {
    ElMessage.error(apiError(error, '用户列表加载失败'));
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editing.value = null;
  Object.assign(form, { email: '', name: '', role: 'viewer', status: 'active', password: '' });
  dialogVisible.value = true;
}

function openEdit(user: User) {
  editing.value = user;
  Object.assign(form, { email: user.email, name: user.name, role: user.role, status: user.status, password: '' });
  dialogVisible.value = true;
}

async function save() {
  if (!formRef.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  if (editing.value && form.password && form.password.length < 10) {
    return ElMessage.warning('新密码至少 10 位');
  }
  saving.value = true;
  try {
    if (editing.value) {
      await adminApi.updateUser(editing.value.id, {
        name: form.name || undefined,
        role: form.role,
        status: form.status,
        password: form.password || undefined,
      });
      ElMessage.success('用户已更新');
    } else {
      await adminApi.createUser({
        email: form.email.trim(),
        password: form.password,
        name: form.name || undefined,
        role: form.role,
      });
      ElMessage.success('用户已创建');
    }
    dialogVisible.value = false;
    await load();
  } catch (error) {
    ElMessage.error(apiError(error, '保存用户失败'));
  } finally {
    saving.value = false;
  }
}

onMounted(() => load(1));
</script>
