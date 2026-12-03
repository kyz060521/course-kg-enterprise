<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">图谱探索</div>
        <div class="page-desc">Neo4j 投影上的课程知识网络。节点为经审核的概念、章节与算法，边为语义关系。</div>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="loading" @click="loadGraph()">刷新图谱</el-button>
        <el-button v-if="auth.isAdmin" plain type="primary" :icon="SetUp" :loading="rebuilding" @click="rebuild">
          重建投影
        </el-button>
      </div>
    </div>

    <div class="panel filters">
      <el-select v-model="filters.courseId" clearable placeholder="全部课程" style="width: 180px">
        <el-option v-for="course in courses" :key="course.id" :label="course.title" :value="course.id" />
      </el-select>
      <el-select v-model="filters.status" style="width: 130px">
        <el-option label="已通过" value="approved" />
        <el-option label="待审核" value="pending" />
        <el-option label="已拒绝" value="rejected" />
        <el-option label="全部状态" value="all" />
      </el-select>
      <el-select v-model="filters.nodeTypes" multiple collapse-tags clearable placeholder="节点类型" style="width: 210px">
        <el-option v-for="type in ontology?.entityTypes ?? []" :key="type.value" :label="type.label" :value="type.value" />
      </el-select>
      <el-select v-model="filters.relationTypes" multiple collapse-tags clearable placeholder="关系类型" style="width: 210px">
        <el-option v-for="type in ontology?.relationTypes ?? []" :key="type.value" :label="type.label" :value="type.value" />
      </el-select>
      <el-select v-model="filters.limit" style="width: 110px">
        <el-option label="300 节点" :value="300" />
        <el-option label="500 节点" :value="500" />
        <el-option label="1000 节点" :value="1000" />
      </el-select>
      <el-select
        v-model="searchPick"
        filterable
        remote
        clearable
        reserve-keyword
        placeholder="搜索概念并定位…"
        :remote-method="searchNodes"
        :loading="searching"
        style="width: 220px"
        @change="onSearchPick"
      >
        <el-option v-for="node in searchResults" :key="node.id" :label="`${node.name} · ${typeLabel(node.type)}`" :value="node.id" />
      </el-select>
      <div class="spacer"></div>
      <el-button type="primary" :icon="Search" @click="loadGraph()">应用筛选</el-button>
    </div>

    <div class="graph-layout mt-16">
      <div class="panel graph-canvas">
        <div id="graph-network"></div>
        <div class="graph-toolbar">
          <el-switch v-model="physicsOn" size="small" active-text="力导向" @change="togglePhysics" />
          <el-divider direction="vertical" />
          <el-button size="small" text :icon="FullScreen" @click="fit">适应画布</el-button>
          <el-button size="small" text :icon="Download" @click="exportPng">导出 PNG</el-button>
        </div>
        <div v-if="!loading && graph.nodes.length === 0" class="empty" style="position: absolute; inset: 0; display: grid; place-content: center">
          <div>
            <div class="empty-icon"><el-icon><Share /></el-icon></div>
            <div>当前筛选下没有图谱节点</div>
            <div style="margin-top: 6px; font-size: 12px">请放宽状态或节点类型筛选，或先完成实体审核</div>
          </div>
        </div>
        <div v-if="loading" style="position: absolute; inset: 0; display: grid; place-items: center; background: rgba(248, 250, 252, 0.82)">
          <el-icon class="is-loading" style="font-size: 26px; color: #2563eb"><Loading /></el-icon>
        </div>
      </div>

      <aside class="panel graph-side">
        <div class="panel-head">
          <div>
            <div class="panel-title">{{ selected ? '节点详情' : '图谱概览' }}</div>
            <div class="panel-sub">{{ selected ? selected.key : `${graph.nodes.length} 节点 · ${graph.edges.length} 关系` }}</div>
          </div>
          <el-button v-if="selected" text :icon="Close" @click="clearSelection">清除</el-button>
        </div>

        <div v-if="selected" class="graph-side-body">
          <span class="chip" :style="{ background: `${typeColor(selected.type)}18`, color: typeColor(selected.type) }">
            <span class="type-dot" :style="{ background: typeColor(selected.type) }"></span>
            {{ typeLabel(selected.type) }}
          </span>
          <div class="node-title">{{ selected.name }}</div>
          <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 16px">
            <StatusTag :status="selected.status" />
            <span class="muted" style="font-size: 12px">置信度 {{ (selected.confidence * 100).toFixed(0) }}%</span>
          </div>

          <div class="detail-block">
            <div class="detail-label">语义描述</div>
            <div class="detail-value">{{ selected.description || '暂无描述' }}</div>
          </div>
          <div class="detail-block">
            <div class="detail-label">所属课程</div>
            <div class="detail-value">{{ courseNames(selected.courseIds) }}</div>
          </div>
          <div class="detail-block">
            <div class="detail-label">关联关系（{{ connectedFacts.length }}）</div>
            <div v-if="connectedFacts.length" class="fact-list">
              <div v-for="edge in connectedFacts" :key="edge.id" class="fact-item">
                <span>{{ otherName(edge) }}</span>
                <span class="chip gray" style="margin-left: auto">{{ relationLabel(edge.type) }}</span>
              </div>
            </div>
            <div v-else class="muted" style="font-size: 12.5px">该节点暂无一跳关系</div>
          </div>
          <el-button type="primary" plain style="width: 100%" :icon="Share" @click="expandNeighbors">展开一跳邻居</el-button>
        </div>

        <div v-else class="graph-side-body">
          <div class="detail-block">
            <div class="detail-label">节点类型分布</div>
            <div class="legend" style="flex-direction: column; align-items: flex-start; gap: 9px; margin-top: 10px">
              <div v-for="item in nodeTypeStats" :key="item.type" class="legend-item" style="width: 100%">
                <span class="type-dot" :style="{ background: item.color }"></span>
                <span>{{ item.label }}</span>
                <strong style="margin-left: auto">{{ item.count }}</strong>
              </div>
            </div>
          </div>
          <div class="detail-block">
            <div class="detail-label">关系类型</div>
            <div class="legend" style="flex-direction: column; align-items: flex-start; gap: 9px; margin-top: 10px">
              <div v-for="item in edgeTypeStats" :key="item.type" class="legend-item" style="width: 100%">
                <span class="type-dot" :style="{ background: item.color }"></span>
                <span>{{ item.label }}</span>
                <strong style="margin-left: auto">{{ item.count }}</strong>
              </div>
            </div>
          </div>
          <div class="quote" style="font-size: 12px">
            点击任意节点查看实体详情；节点大小代表图谱层级，边颜色代表语义关系。使用「展开一跳邻居」可从 PostgreSQL 事实源补充邻域。
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { Close, Download, FullScreen, Loading, Refresh, Search, SetUp, Share } from '@element-plus/icons-vue';
import { Network } from 'vis-network/standalone';
import { graphApi } from '@/api/graph';
import { coursesApi } from '@/api/courses';
import { systemApi } from '@/api/system';
import { apiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import StatusTag from '@/components/StatusTag.vue';
import type { Course, GraphData, GraphEdge, GraphNode, Ontology } from '@/types';

const auth = useAuthStore();
const courses = ref<Course[]>([]);
const ontology = ref<Ontology | null>(null);
const graph = ref<GraphData>({ nodes: [], edges: [] });
const loading = ref(false);
const rebuilding = ref(false);
const selected = ref<GraphNode | null>(null);
const physicsOn = ref(true);
const searchPick = ref<string>('');
const searchResults = ref<GraphNode[]>([]);
const searching = ref(false);
const filters = reactive({
  courseId: '',
  status: 'approved' as 'all' | 'pending' | 'approved' | 'rejected',
  nodeTypes: [] as string[],
  relationTypes: [] as string[],
  limit: 300,
});

let network: Network | null = null;

const entityColorMap = computed(() => {
  const map = new Map<string, string>();
  ontology.value?.entityTypes.forEach((item) => map.set(item.value, item.color));
  return map;
});
const relationColorMap = computed(() => {
  const map = new Map<string, string>();
  ontology.value?.relationTypes.forEach((item) => map.set(item.value, item.color));
  return map;
});
const courseMap = computed(() => new Map(courses.value.map((course) => [course.id, course.title])));

function typeColor(type: string) {
  return entityColorMap.value.get(type) ?? '#64748b';
}
function typeLabel(type: string) {
  return ontology.value?.entityTypes.find((item) => item.value === type)?.label ?? type;
}
function relationLabel(type: string) {
  return ontology.value?.relationTypes.find((item) => item.value === type)?.label ?? type;
}
function relationColor(type: string) {
  return relationColorMap.value.get(type) ?? '#94a3b8';
}
function courseNames(ids: string[]) {
  return ids.map((id) => courseMap.value.get(id) ?? id.slice(0, 8)).join('、') || '—';
}

function nodeVisual(node: GraphNode) {
  return {
    id: node.id,
    label: node.name,
    title: `${node.name}\n${typeLabel(node.type)} · 置信度 ${(node.confidence * 100).toFixed(0)}%`,
    shape: 'box',
    margin: { top: 8, bottom: 8, left: 12, right: 12 },
    widthConstraint: { maximum: 180 },
    color: {
      background: '#ffffff',
      border: typeColor(node.type),
      highlight: { background: `${typeColor(node.type)}18`, border: '#1e293b' },
      hover: { background: `${typeColor(node.type)}0f`, border: typeColor(node.type) },
    },
    borderWidth: node.type === 'CHAPTER' ? 2.5 : 1.6,
    font: {
      size: node.type === 'CHAPTER' ? 13 : 12,
      color: '#1e293b',
      face: 'Segoe UI, Microsoft YaHei',
      bold: node.type === 'CHAPTER' ? 'bold' : undefined,
    },
  };
}

const connectedFacts = computed(() => {
  if (!selected.value) return [];
  return graph.value.edges.filter((edge) => edge.source === selected.value!.id || edge.target === selected.value!.id);
});

function otherName(edge: GraphEdge) {
  if (!selected.value) return '';
  const otherId = edge.source === selected.value.id ? edge.target : edge.source;
  return graph.value.nodes.find((node) => node.id === otherId)?.name ?? otherId.slice(0, 8);
}

const nodeTypeStats = computed(() => {
  const counts = new Map<string, number>();
  graph.value.nodes.forEach((node) => counts.set(node.type, (counts.get(node.type) ?? 0) + 1));
  return [...counts.entries()]
    .map(([type, count]) => ({ type, count, label: typeLabel(type), color: typeColor(type) }))
    .sort((a, b) => b.count - a.count);
});

const edgeTypeStats = computed(() => {
  const counts = new Map<string, number>();
  graph.value.edges.forEach((edge) => counts.set(edge.type, (counts.get(edge.type) ?? 0) + 1));
  return [...counts.entries()]
    .map(([type, count]) => ({ type, count, label: relationLabel(type), color: relationColor(type) }))
    .sort((a, b) => b.count - a.count);
});

async function loadGraph(preserveSelection = false) {
  loading.value = true;
  const previousId = preserveSelection ? selected.value?.id : null;
  try {
    graph.value = await graphApi.get({
      courseId: filters.courseId || undefined,
      status: filters.status,
      nodeTypes: filters.nodeTypes,
      relationTypes: filters.relationTypes,
      limit: filters.limit,
    });
    selected.value = previousId ? graph.value.nodes.find((node) => node.id === previousId) ?? null : null;
    await nextTick();
    renderNetwork();
  } catch (error) {
    ElMessage.error(apiError(error, '图谱加载失败'));
  } finally {
    loading.value = false;
  }
}

function edgeVisual(edge: GraphEdge) {
  return {
    id: edge.id,
    from: edge.source,
    to: edge.target,
    arrows: { to: { enabled: true, scaleFactor: 0.55 } },
    color: {
      color: relationColor(edge.type),
      highlight: relationColor(edge.type),
      hover: relationColor(edge.type),
      opacity: 0.66,
    },
    width: 1.2 + edge.confidence,
    title: relationLabel(edge.type),
  };
}

function centerGraph(scale = 0.8) {
  if (!network) return;
  const values = Object.values(network.getPositions());
  if (!values.length) return;
  const xs = values.map((point) => point.x);
  const ys = values.map((point) => point.y);
  const position = {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
  network.moveTo({
    position,
    scale,
    animation: { duration: 600, easingFunction: 'easeInOutQuad' },
  });
  network.redraw();
}

function renderNetwork() {
  const nodeRows = graph.value.nodes.map((node) => nodeVisual(node));
  const edgeRows = graph.value.edges.map((edge) => edgeVisual(edge));

  if (!network) {
    const container = document.getElementById('graph-network');
    if (!container) return;
    network = new Network(
      container,
      { nodes: nodeRows, edges: edgeRows },
      {
        autoResize: true,
        physics: {
          enabled: true,
          stabilization: { enabled: true, iterations: 90, fit: false },
          barnesHut: {
            gravitationalConstant: -2600,
            centralGravity: 0.8,
            springLength: 100,
            springConstant: 0.06,
            damping: 0.45,
            avoidOverlap: 0.15,
          },
        },
        layout: { improvedLayout: true },
        interaction: { hover: true, tooltipDelay: 180, navigationButtons: false, keyboard: false },
        nodes: { shape: 'dot', borderWidthSelected: 4 },
        edges: { smooth: { enabled: true, type: 'continuous', roundness: 0.25 }, selectionWidth: 2 },
      },
    );
    network.on('click', (params) => {
      if (params.nodes?.length) {
        const node = graph.value.nodes.find((item) => item.id === params.nodes[0]);
        if (node) selected.value = node;
      } else {
        selected.value = null;
      }
    });
    network.once('stabilizationIterationsDone', () => {
      setTimeout(() => {
        network?.setOptions({ physics: { enabled: false } });
        physicsOn.value = false;
        network?.redraw();
        centerGraph();
      }, 120);
    });
  } else {
    network.setData({ nodes: nodeRows, edges: edgeRows });
  }
  if (physicsOn.value) network?.setOptions({ physics: { enabled: true } });
}

async function searchNodes(query: string) {
  if (!query.trim()) {
    searchResults.value = [];
    return;
  }
  searching.value = true;
  try {
    searchResults.value = await graphApi.search(query.trim(), 10);
  } catch (error) {
    ElMessage.error(apiError(error, '概念搜索失败'));
  } finally {
    searching.value = false;
  }
}

function onSearchPick(id: string) {
  if (!id) return;
  let node = graph.value.nodes.find((item) => item.id === id);
  if (!node) {
    node = searchResults.value.find((item) => item.id === id);
    if (node) {
      graph.value.nodes.push(node);
      renderNetwork();
    }
  }
  if (!node) return;
  selected.value = node;
  network?.selectNodes([node.id]);
  network?.focus(node.id, { scale: 1.25, animation: { duration: 500, easingFunction: 'easeInOutQuad' } });
}

async function expandNeighbors() {
  if (!selected.value) return;
  try {
    const result = await graphApi.neighbors(selected.value.id, 1);
    const existingNodeIds = new Set(graph.value.nodes.map((node) => node.id));
    const existingEdgeIds = new Set(graph.value.edges.map((edge) => edge.id));
    const newNodes = result.nodes.filter((node) => !existingNodeIds.has(node.id));
    const newEdges = result.edges.filter((edge) => !existingEdgeIds.has(edge.id));
    graph.value.nodes.push(...newNodes);
    graph.value.edges.push(...newEdges);
    renderNetwork();
    ElMessage.success(`已补充 ${newNodes.length} 个邻居节点、${newEdges.length} 条关系`);
  } catch (error) {
    ElMessage.error(apiError(error, '邻域展开失败'));
  }
}

function clearSelection() {
  selected.value = null;
  network?.unselectAll();
}

function fit() {
  if (!network) return;
  network.setOptions({ physics: { enabled: false } });
  physicsOn.value = false;
  centerGraph(0.42);
}

function togglePhysics(value: boolean) {
  network?.setOptions({ physics: { enabled: value } });
}

function exportPng() {
  const canvas = document.querySelector<HTMLCanvasElement>('#graph-network canvas');
  if (!canvas) return ElMessage.warning('画布尚未初始化');
  const link = document.createElement('a');
  link.download = `course-kg-graph-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

async function rebuild() {
  rebuilding.value = true;
  try {
    const result = await graphApi.rebuild();
    ElMessage.success(`投影重建完成：${result.entities} 个实体、${result.relations} 条关系`);
    await loadGraph();
  } catch (error) {
    ElMessage.error(apiError(error, '图谱重建失败'));
  } finally {
    rebuilding.value = false;
  }
}

async function bootstrap() {
  try {
    const [coursePage, ontologyData] = await Promise.all([
      coursesApi.list({ page: 1, pageSize: 100 }),
      systemApi.ontology(),
    ]);
    courses.value = coursePage.items;
    ontology.value = ontologyData;
  } catch (error) {
    ElMessage.error(apiError(error, '基础数据加载失败'));
  }
  await loadGraph();
}

onMounted(bootstrap);
onBeforeUnmount(() => {
  network?.destroy();
  network = null;
});
</script>
