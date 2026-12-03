<template>
  <el-tag :type="meta.type" :effect="effect" size="small" round>{{ meta.label }}</el-tag>
</template>

<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(defineProps<{ status: string; effect?: 'light' | 'plain' | 'dark' }>(), {
  effect: 'light',
});

const MAP: Record<string, { label: string; type: 'success' | 'warning' | 'danger' | 'info' | 'primary' }> = {
  approved: { label: '已通过', type: 'success' },
  pending: { label: '待审核', type: 'warning' },
  rejected: { label: '已拒绝', type: 'danger' },
  queued: { label: '排队中', type: 'info' },
  running: { label: '执行中', type: 'primary' },
  succeeded: { label: '已完成', type: 'success' },
  partial: { label: '部分成功', type: 'warning' },
  failed: { label: '失败', type: 'danger' },
  active: { label: '启用', type: 'success' },
  disabled: { label: '停用', type: 'info' },
  ok: { label: '正常', type: 'success' },
  no_context: { label: '无上下文', type: 'warning' },
  error: { label: '异常', type: 'danger' },
};

const meta = computed(() => MAP[props.status] ?? { label: props.status, type: 'info' as const });
</script>
