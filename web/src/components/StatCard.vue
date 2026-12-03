<template>
  <div class="panel stat-card">
    <div class="stat-icon" :style="{ background: background, color: color }">
      <el-icon><component :is="icon" /></el-icon>
    </div>
    <div>
      <div class="stat-value">{{ value }}</div>
      <div class="stat-label">{{ label }}</div>
      <div v-if="extra" class="stat-extra">{{ extra }}</div>
    </div>
    <div v-if="trend" class="stat-trend">{{ trend }}</div>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string;
    value: string | number;
    icon: string;
    color?: string;
    background?: string;
    extra?: string;
    trend?: string;
  }>(),
  { color: '#2563eb', background: '#eff6ff', extra: '', trend: '' },
);
</script>
