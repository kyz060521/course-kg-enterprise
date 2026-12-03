<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">审计日志</div>
        <div class="page-desc">覆盖登录、课程、实体、关系、导入、问答与图谱重建的关键操作，包含请求 ID、来源 IP 与元数据。</div>
      </div>
      <div class="page-actions">
        <el-button :icon="Download" @click="exportCsv">导出当前页</el-button>
        <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
      </div>
    </div>

    <div class="panel">
      <div class="filters">
        <el-select v-model="actionFilter" clearable placeholder="操作类型" style="width: 210px" @change="load(1)">
          <el-option v-for="action in actionOptions" :key="action" :label="actionLabel(action)" :value="action" />
        </el-select>
        <div class="spacer"></div>
        <span class="chip gray">共 {{ pagination.total }} 条记录</span>
      </div>

      <el-table v-loading="loading" :data="logs" style="width: 100%">
        <el-table-column label="时间" width="170">
          <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作者" min-width="180">
          <template #default="{ row }">
            <div>{{ row.actorEmail || '系统 / 匿名' }}</div>
            <div class="mono-id">{{ row.actorId || '—' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="150">
          <template #default="{ row }">
            <span class="chip">{{ actionLabel(row.action) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="资源" width="160">
          <template #default="{ row }">
            <div>{{ row.resourceType }}</div>
            <div class="mono-id">{{ truncate(row.resourceId || '—', 18) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="来源" min-width="150">
          <template #default="{ row }">
            <div class="mono">{{ row.ip || '—' }}</div>
            <div class="muted" style="font-size: 11px; margin-top: 2px">{{ truncate(row.userAgent || '', 42) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="请求 ID" width="150">
          <template #default="{ row }"><span class="mono-id">{{ truncate(row.requestId || '', 16) }}</span></template>
        </el-table-column>
        <el-table-column label="元数据" width="90" align="center">
          <template #default="{ row }">
            <el-popover placement="left" width="420" trigger="click">
              <template #reference>
                <el-button text type="primary" size="small">查看</el-button>
              </template>
              <pre style="margin: 0; font-size: 11.5px; white-space: pre-wrap; word-break: break-all">{{ JSON.stringify(row.metadata ?? {}, null, 2) }}</pre>
            </el-popover>
          </template>
        </el-table-column>
        <template #empty><EmptyBlock text="暂无审计记录" /></template>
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
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Download, Refresh } from '@element-plus/icons-vue';
import { adminApi } from '@/api/admin';
import { apiError } from '@/api/http';
import EmptyBlock from '@/components/EmptyBlock.vue';
import { formatDateTime, truncate } from '@/utils/format';
import type { AuditLog } from '@/types';

const logs = ref<AuditLog[]>([]);
const loading = ref(false);
const actionFilter = ref('');
const pagination = reactive({ page: 1, pageSize: 20, total: 0 });

const actionOptions = [
  'auth.login',
  'auth.login_failed',
  'auth.logout',
  'course.create',
  'course.update',
  'course.delete',
  'entity.create',
  'entity.update',
  'entity.review',
  'entity.delete',
  'relation.create',
  'relation.review',
  'import.corpus.create',
  'import.retry',
  'extraction.create',
  'qa.ask',
  'graph.rebuild',
  'user.create',
  'user.update',
];

const ACTION_LABELS: Record<string, string> = {
  'auth.login': '登录成功',
  'auth.login_failed': '登录失败',
  'auth.logout': '退出登录',
  'course.create': '新建课程',
  'course.update': '更新课程',
  'course.delete': '删除课程',
  'entity.create': '新建实体',
  'entity.update': '更新实体',
  'entity.review': '审核实体',
  'entity.delete': '删除实体',
  'relation.create': '新建关系',
  'relation.review': '审核关系',
  'import.corpus.create': '创建导入',
  'import.retry': '重试任务',
  'extraction.create': '创建抽取',
  'qa.ask': '智能问答',
  'graph.rebuild': '重建图谱',
  'user.create': '新建用户',
  'user.update': '更新用户',
};

function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? action;
}

async function load(page = pagination.page) {
  loading.value = true;
  pagination.page = page;
  try {
    const result = await adminApi.auditLogs({
      page,
      pageSize: pagination.pageSize,
      action: actionFilter.value || undefined,
    });
    logs.value = result.items;
    Object.assign(pagination, result.pagination);
  } catch (error) {
    ElMessage.error(apiError(error, '审计日志加载失败'));
  } finally {
    loading.value = false;
  }
}

function exportCsv() {
  if (!logs.value.length) return ElMessage.warning('当前页没有可导出的记录');
  const header = ['时间', '操作者', '操作', '资源类型', '资源ID', 'IP', '请求ID', '元数据'];
  const rows = logs.value.map((log) => [
    formatDateTime(log.createdAt),
    log.actorEmail ?? '',
    actionLabel(log.action),
    log.resourceType,
    log.resourceId ?? '',
    log.ip ?? '',
    log.requestId ?? '',
    JSON.stringify(log.metadata ?? {}),
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

onMounted(() => load(1));
</script>
