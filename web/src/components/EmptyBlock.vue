<template>
  <div class="empty">
    <div class="empty-icon"><el-icon><Box /></el-icon></div>
    <div>{{ text }}</div>
    <div v-if="hint" style="margin-top: 6px; font-size: 12px">{{ hint }}</div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ text?: string; hint?: string }>(), {
  text: '暂无数据',
  hint: '',
});
</script>
