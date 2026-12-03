<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">运营驾驶舱</div>
        <div class="page-desc">课程语料、图谱资产、问答质量与后台任务的一站式视图</div>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="loading" @click="load">刷新数据</el-button>
        <el-button v-if="auth.canEdit" type="primary" :icon="UploadFilled" @click="router.push('/imports')">导入语料</el-button>
        <el-button type="primary" plain :icon="ChatDotRound" @click="router.push('/qa')">发起问答</el-button>
      </div>
    </div>

    <el-skeleton v-if="loading && !data" :rows="8" animated />

    <template v-else-if="data">
      <div class="grid stat-grid">
        <StatCard
          label="课程资产"
          :value="data.courses"
          icon="Reading"
          color="#2563eb"
          background="#eff6ff"
          :extra="`${data.chunks} 个语料分块已入库`"
        />
        <StatCard
          label="图谱概念"
          :value="data.entities.approved"
          icon="Share"
          color="#7c3aed"
          background="#f5f3ff"
          :extra="`待审核 ${data.entities.pending} · 已拒绝 ${data.entities.rejected}`"
        />
        <StatCard
          label="图谱关系"
          :value="data.relations.approved"
          icon="Connection"
          color="#0f766e"
          background="#ecfdf5"
          :extra="`Neo4j 投影 ${data.graph?.relations ?? 0} 条边`"
        />
        <StatCard
          label="问答请求"
          :value="data.qa.total"
          icon="ChatLineRound"
          color="#b45309"
          background="#fffbeb"
          :extra="`近 7 天 ${data.qa.last7d} 次 · 均值 ${data.qa.avgLatencyMs} ms`"
        />
      </div>

      <div class="grid two-col mt-16">
        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">问答运营趋势</div>
              <div class="panel-sub">近 14 天问答调用量</div>
            </div>
            <span class="chip gray">QA / 日</span>
          </div>
          <div ref="trendRef" style="height: 280px; padding: 6px 8px"></div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">知识审核结构</div>
              <div class="panel-sub">实体状态分布（PostgreSQL 事实源）</div>
            </div>
            <span class="chip green">审核门禁</span>
          </div>
          <div ref="statusRef" style="height: 280px"></div>
        </div>
      </div>

      <div class="grid two-col mt-16">
        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">最近任务</div>
              <div class="panel-sub">语料导入与知识抽取的后台执行记录</div>
            </div>
            <el-button text type="primary" @click="router.push('/imports')">全部任务 →</el-button>
          </div>
          <el-table :data="data.recentJobs" style="width: 100%">
            <el-table-column label="类型" width="90">
              <template #default="{ row }">{{ row.type === 'corpus' ? '语料导入' : '知识抽取' }}</template>
            </el-table-column>
            <el-table-column label="状态" width="100">
              <template #default="{ row }"><StatusTag :status="row.status" /></template>
            </el-table-column>
            <el-table-column label="进度" min-width="160">
              <template #default="{ row }">
                <el-progress
                  :percentage="percent(row.processed, row.total)"
                  :status="row.status === 'failed' ? 'exception' : row.status === 'succeeded' ? 'success' : undefined"
                  :stroke-width="6"
                />
              </template>
            </el-table-column>
            <el-table-column label="创建时间" width="160">
              <template #default="{ row }">{{ fromNow(row.createdAt) }}</template>
            </el-table-column>
            <template #empty><EmptyBlock text="暂无后台任务" /></template>
          </el-table>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">运行概况</div>
              <div class="panel-sub">服务与资产健康度快照</div>
            </div>
            <span class="chip green"><span class="env-dot"></span>服务在线</span>
          </div>
          <div class="panel-pad">
            <div class="detail-block" style="margin-bottom: 14px">
              <div class="detail-label">PostgreSQL 事实源</div>
              <div style="display: flex; justify-content: space-between; font-size: 13px">
                <span>实体 {{ data.entities.approved + data.entities.pending + data.entities.rejected }} 条</span>
                <span class="muted">关系 {{ data.relations.approved + data.relations.pending + data.relations.rejected }} 条</span>
              </div>
            </div>
            <div class="detail-block" style="margin-bottom: 14px">
              <div class="detail-label">Neo4j 图谱投影</div>
              <div style="display: flex; gap: 18px; font-size: 13px">
                <span><strong>{{ data.graph?.concepts ?? 0 }}</strong> 概念</span>
                <span><strong>{{ data.graph?.chunks ?? 0 }}</strong> 分块</span>
                <span><strong>{{ data.graph?.relations ?? 0 }}</strong> 关系</span>
              </div>
            </div>
            <div class="detail-block" style="margin-bottom: 14px">
              <div class="detail-label">账号与审计</div>
              <div style="display: flex; gap: 18px; font-size: 13px">
                <span><strong>{{ data.users }}</strong> 个账号</span>
                <span><strong>{{ data.auditTotal }}</strong> 条审计</span>
              </div>
            </div>
            <div class="detail-block" style="margin-bottom: 0">
              <div class="detail-label">任务队列</div>
              <div class="legend" style="margin-top: 8px">
                <span class="legend-item"><span class="type-dot" style="background: #f59e0b"></span>排队 {{ data.imports.queued ?? 0 }}</span>
                <span class="legend-item"><span class="type-dot" style="background: #2563eb"></span>执行中 {{ data.imports.running ?? 0 }}</span>
                <span class="legend-item"><span class="type-dot" style="background: #10b981"></span>成功 {{ data.imports.succeeded ?? 0 }}</span>
                <span class="legend-item"><span class="type-dot" style="background: #ef4444"></span>失败 {{ data.imports.failed ?? 0 }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import * as echarts from 'echarts';
import { ElMessage } from 'element-plus';
import { ChatDotRound, Refresh, UploadFilled } from '@element-plus/icons-vue';
import StatCard from '@/components/StatCard.vue';
import StatusTag from '@/components/StatusTag.vue';
import EmptyBlock from '@/components/EmptyBlock.vue';
import { systemApi } from '@/api/system';
import { apiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { fromNow, percent } from '@/utils/format';
import type { DashboardData } from '@/types';

const router = useRouter();
const auth = useAuthStore();
const data = ref<DashboardData | null>(null);
const loading = ref(false);
const trendRef = ref<HTMLDivElement>();
const statusRef = ref<HTMLDivElement>();
let trendChart: echarts.ECharts | null = null;
let statusChart: echarts.ECharts | null = null;

async function load() {
  loading.value = true;
  try {
    data.value = await systemApi.dashboard();
    await nextTick();
    renderCharts();
  } catch (error) {
    ElMessage.error(apiError(error, '驾驶舱数据加载失败'));
  } finally {
    loading.value = false;
  }
}

function renderCharts() {
  if (!data.value) return;
  if (trendRef.value) {
    trendChart = trendChart ?? echarts.init(trendRef.value);
    trendChart.setOption({
      grid: { left: 34, right: 22, top: 24, bottom: 30 },
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'category',
        data: data.value.trend.map((item) => item.day.slice(5)),
        axisLine: { lineStyle: { color: '#e2e8f0' } },
        axisLabel: { color: '#94a3b8', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        splitLine: { lineStyle: { color: '#f1f5f9' } },
        axisLabel: { color: '#94a3b8', fontSize: 11 },
      },
      series: [
        {
          type: 'line',
          smooth: true,
          symbol: 'circle',
          symbolSize: 7,
          data: data.value.trend.map((item) => item.count),
          lineStyle: { width: 2.5, color: '#2563eb' },
          itemStyle: { color: '#2563eb', borderColor: '#fff', borderWidth: 2 },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(37,99,235,0.22)' },
              { offset: 1, color: 'rgba(37,99,235,0.02)' },
            ]),
          },
        },
      ],
    });
  }
  if (statusRef.value) {
    statusChart = statusChart ?? echarts.init(statusRef.value);
    const counts = data.value.entities;
    statusChart.setOption({
      tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
      legend: { bottom: 8, icon: 'circle', itemWidth: 9, textStyle: { color: '#64748b', fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['46%', '70%'],
          center: ['50%', '46%'],
          avoidLabelOverlap: true,
          itemStyle: { borderRadius: 6, borderColor: '#fff', borderWidth: 3 },
          label: { show: false },
          data: [
            { value: counts.approved ?? 0, name: '已通过', itemStyle: { color: '#10b981' } },
            { value: counts.pending ?? 0, name: '待审核', itemStyle: { color: '#f59e0b' } },
            { value: counts.rejected ?? 0, name: '已拒绝', itemStyle: { color: '#ef4444' } },
          ],
        },
      ],
    });
  }
}

function onResize() {
  trendChart?.resize();
  statusChart?.resize();
}

onMounted(() => {
  load();
  window.addEventListener('resize', onResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize);
  trendChart?.dispose();
  statusChart?.dispose();
});
</script>
