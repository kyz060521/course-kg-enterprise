<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">系统运维</div>
        <div class="page-desc">依赖健康、图谱投影、检索索引与接口文档的统一运维入口。</div>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="loading" @click="load">刷新状态</el-button>
        <el-button type="primary" plain :icon="SetUp" :loading="rebuilding" @click="rebuild">重建图谱投影</el-button>
      </div>
    </div>

    <el-skeleton v-if="loading && !health" :rows="6" animated />

    <template v-else>
      <div class="grid stat-grid">
        <StatCard
          label="服务状态"
          :value="health?.status === 'ok' ? '正常' : '降级'"
          icon="Monitor"
          :color="health?.status === 'ok' ? '#059669' : '#d97706'"
          :background="health?.status === 'ok' ? '#ecfdf5' : '#fffbeb'"
          :extra="`运行 ${formatDuration(health?.uptimeSeconds ?? 0)}`"
        />
        <StatCard
          label="PostgreSQL"
          :value="health?.checks.database ? '已连接' : '异常'"
          icon="Coin"
          color="#2563eb"
          background="#eff6ff"
          extra="事实源 · 迁移已执行"
        />
        <StatCard
          label="Neo4j"
          :value="health?.checks.neo4j ? '已连接' : '异常'"
          icon="Share"
          color="#7c3aed"
          background="#f5f3ff"
          :extra="`${graphStats?.neo4j?.concepts ?? 0} 概念 · ${graphStats?.neo4j?.relations ?? 0} 关系`"
        />
        <StatCard
          label="模型 Provider"
          :value="health?.llm.provider ?? '—'"
          icon="MagicStick"
          color="#b45309"
          background="#fffbeb"
          :extra="health?.llm.model ?? '模型未配置'"
        />
      </div>

      <div class="grid two-col mt-16">
        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">依赖健康检查</div>
              <div class="panel-sub">/health/ready 与 /system/health 的实时结果</div>
            </div>
            <span class="chip" :class="health?.status === 'ok' ? 'green' : 'amber'">{{ health?.status ?? 'unknown' }}</span>
          </div>
          <div class="panel-pad">
            <div class="fact-list">
              <div class="fact-item">
                <span class="type-dot" :style="{ background: health?.checks.database ? '#10b981' : '#ef4444' }"></span>
                <span>PostgreSQL 连接</span>
                <span style="margin-left: auto" class="muted">{{ health?.checks.database ? 'healthy' : 'down' }}</span>
              </div>
              <div class="fact-item">
                <span class="type-dot" :style="{ background: health?.checks.neo4j ? '#10b981' : '#ef4444' }"></span>
                <span>Neo4j 连接</span>
                <span style="margin-left: auto" class="muted">{{ health?.checks.neo4j ? 'healthy' : 'down' }}</span>
              </div>
              <div class="fact-item">
                <span class="type-dot" :style="{ background: health?.llm.ok ? '#10b981' : '#f59e0b' }"></span>
                <span>LLM Provider</span>
                <span style="margin-left: auto" class="muted">{{ health?.llm.provider }} / {{ health?.llm.model }}</span>
              </div>
              <div class="fact-item">
                <span class="type-dot" :style="{ background: (health?.queuedJobs ?? 0) > 0 ? '#f59e0b' : '#10b981' }"></span>
                <span>排队任务</span>
                <span style="margin-left: auto" class="muted">{{ health?.queuedJobs ?? 0 }} 个</span>
              </div>
            </div>

            <div class="detail-block" style="margin-top: 20px; margin-bottom: 0">
              <div class="detail-label">运行时</div>
              <div class="detail-value" style="font-size: 12.5px">
                Node {{ health?.node }} · 应用版本 {{ health?.version }} · 已运行 {{ formatDuration(health?.uptimeSeconds ?? 0) }}
              </div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">图谱与检索索引</div>
              <div class="panel-sub">PostgreSQL 事实源与 Neo4j 投影的资产对账</div>
            </div>
            <span class="chip green">投影一致</span>
          </div>
          <div class="panel-pad">
            <div class="detail-block">
              <div class="detail-label">PostgreSQL</div>
              <div class="legend">
                <span>实体 <strong>{{ graphStats?.postgres?.entities?.approved ?? 0 }}</strong> 已通过</span>
                <span>关系 <strong>{{ graphStats?.postgres?.relations?.approved ?? 0 }}</strong> 已通过</span>
                <span>提及 <strong>{{ graphStats?.postgres?.links ?? 0 }}</strong> 条</span>
              </div>
            </div>
            <div class="detail-block">
              <div class="detail-label">Neo4j 投影</div>
              <div class="legend">
                <span>概念 <strong>{{ graphStats?.neo4j?.concepts ?? 0 }}</strong></span>
                <span>课程 <strong>{{ graphStats?.neo4j?.courses ?? 0 }}</strong></span>
                <span>分块 <strong>{{ graphStats?.neo4j?.chunks ?? 0 }}</strong></span>
                <span>关系 <strong>{{ graphStats?.neo4j?.relations ?? 0 }}</strong></span>
              </div>
            </div>
            <div class="detail-block" style="margin-bottom: 0">
              <div class="detail-label">BM25 检索索引</div>
              <div class="detail-value" style="font-size: 12.5px">
                {{ retrieval?.documents ?? 0 }} 个文档 · {{ retrieval?.terms ?? 0 }} 个词项 ·
                构建于 {{ formatDateTime(retrieval?.builtAt) }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="grid two-col mt-16">
        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">接口与契约</div>
              <div class="panel-sub">OpenAPI 由 Zod Schema 生成，前后端共用同一份契约</div>
            </div>
          </div>
          <div class="panel-pad">
            <div class="fact-list">
              <div class="fact-item">
                <el-icon><Document /></el-icon>
                <span>Swagger UI</span>
                <a style="margin-left: auto; color: #2563eb" href="/api/docs" target="_blank" rel="noreferrer">/api/docs ↗</a>
              </div>
              <div class="fact-item">
                <el-icon><Document /></el-icon>
                <span>OpenAPI JSON</span>
                <a style="margin-left: auto; color: #2563eb" href="/api/openapi.json" target="_blank" rel="noreferrer">/api/openapi.json ↗</a>
              </div>
              <div class="fact-item">
                <el-icon><Monitor /></el-icon>
                <span>健康检查</span>
                <a style="margin-left: auto; color: #2563eb" href="/health/ready" target="_blank" rel="noreferrer">/health/ready ↗</a>
              </div>
              <div class="fact-item">
                <el-icon><DataLine /></el-icon>
                <span>Prometheus 指标</span>
                <span class="muted" style="margin-left: auto">/metrics · Bearer Token</span>
              </div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">技术架构</div>
              <div class="panel-sub">企业版分层与运行时依赖</div>
            </div>
          </div>
          <div class="panel-pad">
            <div class="legend" style="flex-direction: column; align-items: stretch; gap: 10px">
              <div class="fact-item"><span class="chip">API</span><span>Express 5 · JWT/RBAC · Zod · Pino</span></div>
              <div class="fact-item"><span class="chip">DATA</span><span>PostgreSQL 17 · Knex 迁移 · SKIP LOCKED 队列</span></div>
              <div class="fact-item"><span class="chip">GRAPH</span><span>Neo4j 5 · 约束/索引 · 语义关系投影</span></div>
              <div class="fact-item"><span class="chip">WEB</span><span>Vue 3 · TypeScript · Element Plus · ECharts · vis-network</span></div>
              <div class="fact-item"><span class="chip">OPS</span><span>Docker Compose · 多阶段镜像 · CI 流水线</span></div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { DataLine, Document, MagicStick, Monitor, Refresh, SetUp } from '@element-plus/icons-vue';
import StatCard from '@/components/StatCard.vue';
import { systemApi } from '@/api/system';
import { graphApi } from '@/api/graph';
import { apiError } from '@/api/http';
import { formatDateTime, formatDuration } from '@/utils/format';
import type { HealthDetail } from '@/types';

interface GraphStats {
  postgres: {
    entities: Record<string, number>;
    relations: Record<string, number>;
    links: number;
  };
  neo4j: { concepts: number; courses: number; chunks: number; relations: number } | null;
}

const health = ref<HealthDetail | null>(null);
const graphStats = ref<GraphStats | null>(null);
const retrieval = ref<{ documents: number; terms: number; builtAt: string } | null>(null);
const loading = ref(false);
const rebuilding = ref(false);

async function load() {
  loading.value = true;
  try {
    const [healthData, statsData, retrievalData] = await Promise.all([
      systemApi.health(),
      graphApi.stats() as Promise<GraphStats>,
      systemApi.retrieval(),
    ]);
    health.value = healthData;
    graphStats.value = statsData;
    retrieval.value = retrievalData;
  } catch (error) {
    ElMessage.error(apiError(error, '系统状态加载失败'));
  } finally {
    loading.value = false;
  }
}

async function rebuild() {
  try {
    await ElMessageBox.confirm(
      '将以 PostgreSQL 事实源全量重建 Neo4j 概念、关系与提及投影。期间图谱查询可能出现短暂空窗，确认继续？',
      '重建图谱投影',
      { type: 'warning', confirmButtonText: '开始重建' },
    );
    rebuilding.value = true;
    const result = await graphApi.rebuild();
    ElMessage.success(`重建完成：${result.entities} 实体 · ${result.relations} 关系 · ${result.links} 提及`);
    await load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(apiError(error, '重建图谱失败'));
  } finally {
    rebuilding.value = false;
  }
}

onMounted(load);
</script>
