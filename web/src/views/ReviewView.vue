<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">实体审核</div>
        <div class="page-desc">LLM / 启发式抽取的候选知识与人工录入知识在此完成质量门禁，审核结果实时同步 Neo4j 投影。</div>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="loading" @click="reloadAll">刷新</el-button>
        <el-button v-if="auth.canEdit" type="primary" :icon="Plus" @click="openEntityDialog()">
          新建实体
        </el-button>
        <el-button v-if="auth.canEdit" plain type="primary" :icon="Connection" @click="openRelationDialog">
          新建关系
        </el-button>
      </div>
    </div>

    <div class="panel">
      <el-tabs v-model="activeTab" style="padding: 0 18px" @tab-change="onTabChange">
        <el-tab-pane name="entities">
          <template #label>
            <span>实体 <span class="chip gray" style="margin-left: 4px">{{ entityCounts.approved + entityCounts.pending + entityCounts.rejected }}</span></span>
          </template>
        </el-tab-pane>
        <el-tab-pane name="relations">
          <template #label>
            <span>关系 <span class="chip gray" style="margin-left: 4px">{{ relationCounts.approved + relationCounts.pending + relationCounts.rejected }}</span></span>
          </template>
        </el-tab-pane>
      </el-tabs>

      <div class="filters" style="padding-top: 6px">
        <el-select v-model="statusFilter" placeholder="审核状态" clearable style="width: 130px" @change="onFilterChange">
          <el-option label="待审核" value="pending" />
          <el-option label="已通过" value="approved" />
          <el-option label="已拒绝" value="rejected" />
        </el-select>
        <el-select
          v-if="activeTab === 'entities'"
          v-model="entityFilters.type"
          placeholder="实体类型"
          clearable
          style="width: 140px"
          @change="onFilterChange"
        >
          <el-option v-for="type in ontology?.entityTypes ?? []" :key="type.value" :label="type.label" :value="type.value" />
        </el-select>
        <el-select
          v-else
          v-model="relationFilters.type"
          placeholder="关系类型"
          clearable
          style="width: 140px"
          @change="onFilterChange"
        >
          <el-option v-for="type in ontology?.relationTypes ?? []" :key="type.value" :label="type.label" :value="type.value" />
        </el-select>
        <el-select v-model="courseFilter" placeholder="全部课程" clearable style="width: 180px" @change="onFilterChange">
          <el-option v-for="course in courses" :key="course.id" :label="course.title" :value="course.id" />
        </el-select>
        <el-input
          v-model="queryFilter"
          placeholder="搜索名称或描述"
          clearable
          :prefix-icon="Search"
          style="width: 230px"
          @keyup.enter="onFilterChange"
          @clear="onFilterChange"
        />
        <el-button :icon="Search" @click="onFilterChange">查询</el-button>
        <div class="spacer"></div>
        <span class="chip amber">待审 {{ entityCounts.pending }}</span>
        <span class="chip green">通过 {{ entityCounts.approved }}</span>
        <span class="chip red">拒绝 {{ entityCounts.rejected }}</span>
      </div>

      <div v-if="selection.length" style="display: flex; align-items: center; gap: 10px; padding: 10px 20px; background: #f8fbff; border-bottom: 1px solid var(--line)">
        <span style="font-size: 12.5px">已选 <strong>{{ selection.length }}</strong> 项</span>
        <el-button size="small" type="success" :loading="reviewing" @click="bulkReview('approved')">批量通过</el-button>
        <el-button size="small" type="danger" plain :loading="reviewing" @click="bulkReview('rejected')">批量拒绝</el-button>
        <el-button size="small" text @click="clearSelection">清除选择</el-button>
      </div>

      <el-table
        v-if="activeTab === 'entities'"
        v-loading="loading"
        :data="entities"
        row-key="id"
        style="width: 100%"
        @selection-change="onSelectionChange"
      >
        <el-table-column type="selection" width="44" />
        <el-table-column label="实体" min-width="220">
          <template #default="{ row }">
            <div style="cursor: pointer" @click="openEntity(row)">
              <div style="font-weight: 650">{{ row.name }}</div>
              <div class="mono-id">{{ row.key }}</div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="类型" width="110">
          <template #default="{ row }">
            <span class="chip" :style="{ background: `${typeColor(row.type)}16`, color: typeColor(row.type) }">
              <span class="type-dot" :style="{ background: typeColor(row.type) }"></span>
              {{ typeLabel(row.type) }}
            </span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }"><StatusTag :status="row.status" /></template>
        </el-table-column>
        <el-table-column label="置信度" width="110">
          <template #default="{ row }">
            <span :style="{ color: row.confidence >= 0.7 ? '#059669' : row.confidence >= 0.55 ? '#b45309' : '#dc2626', fontWeight: 650 }">
              {{ (row.confidence * 100).toFixed(0) }}%
            </span>
          </template>
        </el-table-column>
        <el-table-column label="来源" width="90">
          <template #default="{ row }">
            <span class="chip gray">{{ sourceLabel(row.source) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="更新时间" width="150">
          <template #default="{ row }">{{ fromNow(row.updatedAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="250" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" @click="openEntity(row)">详情</el-button>
            <el-button v-if="auth.canEdit" text type="primary" @click="openEntityDialog(row)">编辑</el-button>
            <el-button v-if="auth.canEdit && row.status !== 'approved'" text type="success" @click="reviewOne('entities', row.id, 'approved')">通过</el-button>
            <el-button v-if="auth.canEdit && row.status !== 'rejected'" text type="danger" @click="reviewOne('entities', row.id, 'rejected')">拒绝</el-button>
            <el-button v-if="auth.isAdmin" text type="danger" @click="removeEntity(row)">删除</el-button>
          </template>
        </el-table-column>
        <template #empty><EmptyBlock text="当前筛选下暂无实体" /></template>
      </el-table>

      <el-table
        v-else
        v-loading="loading"
        :data="relations"
        row-key="id"
        style="width: 100%"
        @selection-change="onSelectionChange"
      >
        <el-table-column type="selection" width="44" />
        <el-table-column label="关系" min-width="330">
          <template #default="{ row }">
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
              <span style="font-weight: 600">{{ row.sourceName }}</span>
              <span class="chip" :style="{ background: `${relationColor(row.type)}14`, color: relationColor(row.type) }">
                {{ relationLabel(row.type) }} →
              </span>
              <span style="font-weight: 600">{{ row.targetName }}</span>
            </div>
            <div class="muted" style="font-size: 11.5px; margin-top: 3px">
              {{ typeLabel(row.sourceType) }} → {{ typeLabel(row.targetType) }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }"><StatusTag :status="row.status" /></template>
        </el-table-column>
        <el-table-column label="置信度" width="100">
          <template #default="{ row }">{{ (row.confidence * 100).toFixed(0) }}%</template>
        </el-table-column>
        <el-table-column label="更新时间" width="150">
          <template #default="{ row }">{{ fromNow(row.updatedAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="180" fixed="right">
          <template #default="{ row }">
            <el-button v-if="auth.canEdit && row.status !== 'approved'" text type="success" @click="reviewOne('relations', row.id, 'approved')">通过</el-button>
            <el-button v-if="auth.canEdit && row.status !== 'rejected'" text type="danger" @click="reviewOne('relations', row.id, 'rejected')">拒绝</el-button>
          </template>
        </el-table-column>
        <template #empty><EmptyBlock text="当前筛选下暂无关系" /></template>
      </el-table>

      <div class="table-footer">
        <el-pagination
          v-model:current-page="currentPage"
          :page-size="20"
          :total="activeTab === 'entities' ? entityPage.total : relationPage.total"
          layout="total, prev, pager, next"
          @current-change="onPageChange"
        />
      </div>
    </div>

    <el-drawer v-model="detailVisible" :title="detail?.entity.name ?? '实体详情'" size="640px" destroy-on-close>
      <div v-if="detail" v-loading="detailLoading">
        <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 14px">
          <span class="chip" :style="{ background: `${typeColor(detail.entity.type)}16`, color: typeColor(detail.entity.type) }">
            {{ typeLabel(detail.entity.type) }}
          </span>
          <StatusTag :status="detail.entity.status" />
          <span class="muted" style="font-size: 12px">置信度 {{ (detail.entity.confidence * 100).toFixed(0) }}%</span>
        </div>
        <div class="detail-block">
          <div class="detail-label">实体 Key</div>
          <div class="detail-value mono">{{ detail.entity.key }}</div>
        </div>
        <div class="detail-block">
          <div class="detail-label">语义描述</div>
          <div class="detail-value">{{ detail.entity.description || '暂无描述' }}</div>
        </div>
        <div class="detail-block">
          <div class="detail-label">出处（{{ detail.mentions.length }} 个分块）</div>
          <div v-for="mention in detail.mentions" :key="mention.chunkId" class="quote" style="margin-bottom: 8px; max-height: 110px; overflow: hidden">
            <div class="muted" style="font-size: 11px; margin-bottom: 4px">
              {{ mention.courseTitle }} · {{ mention.documentFilename }} · 第 {{ mention.pageNo }} 页 · 权重 {{ mention.weight?.toFixed(2) }}
            </div>
            {{ truncate(mention.text ?? '', 160) }}
          </div>
          <div v-if="detail.mentions.length === 0" class="muted" style="font-size: 12.5px">暂无分块出处</div>
        </div>
        <div class="detail-block">
          <div class="detail-label">关联关系（{{ detail.relations.length }}）</div>
          <div v-if="detail.relations.length" class="fact-list">
            <div v-for="relation in detail.relations" :key="relation.id" class="fact-item">
              <span>{{ relation.sourceName }}</span>
              <span class="chip gray">{{ relationLabel(relation.type) }}</span>
              <span>{{ relation.targetName }}</span>
            </div>
          </div>
          <div v-else class="muted" style="font-size: 12.5px">暂无关联关系</div>
        </div>
      </div>
    </el-drawer>

    <el-dialog v-model="entityDialogVisible" :title="entityEditingId ? '编辑实体' : '新建实体'" width="500px" destroy-on-close>
      <el-form ref="entityFormRef" :model="entityForm" :rules="entityRules" label-position="top">
        <el-form-item label="实体名称" prop="name">
          <el-input v-model="entityForm.name" placeholder="如 遗传算法" />
        </el-form-item>
        <el-form-item label="实体类型" prop="type">
          <el-select v-model="entityForm.type" style="width: 100%">
            <el-option v-for="type in ontology?.entityTypes ?? []" :key="type.value" :label="type.label" :value="type.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="描述">
          <el-input v-model="entityForm.description" type="textarea" :rows="3" placeholder="实体定义、适用场景或教材出处" />
        </el-form-item>
        <el-form-item v-if="entityEditingId" label="审核状态">
          <el-select v-model="entityForm.status" style="width: 100%">
            <el-option label="待审核" value="pending" />
            <el-option label="已通过" value="approved" />
            <el-option label="已拒绝" value="rejected" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="entityDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveEntity">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="relationDialogVisible" title="新建关系" width="560px" destroy-on-close>
      <el-form ref="relationFormRef" :model="relationForm" :rules="relationRules" label-position="top">
        <el-form-item label="源实体" prop="sourceEntityId">
          <el-select
            v-model="relationForm.sourceEntityId"
            filterable
            remote
            :remote-method="loadEntityOptions"
            :loading="entityOptionsLoading"
            placeholder="输入名称搜索已通过实体"
            style="width: 100%"
          >
            <el-option v-for="entity in entityOptions" :key="entity.id" :label="`${entity.name} · ${typeLabel(entity.type)}`" :value="entity.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="关系类型" prop="type">
          <el-select v-model="relationForm.type" style="width: 100%">
            <el-option v-for="type in ontology?.relationTypes ?? []" :key="type.value" :label="type.label" :value="type.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="目标实体" prop="targetEntityId">
          <el-select
            v-model="relationForm.targetEntityId"
            filterable
            remote
            :remote-method="loadEntityOptions"
            :loading="entityOptionsLoading"
            placeholder="输入名称搜索已通过实体"
            style="width: 100%"
          >
            <el-option v-for="entity in entityOptions" :key="entity.id" :label="`${entity.name} · ${typeLabel(entity.type)}`" :value="entity.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="置信度">
          <el-slider v-model="relationForm.confidence" :min="0.1" :max="1" :step="0.05" show-input />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="relationDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveRelation">创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus';
import { Connection, Plus, Refresh, Search } from '@element-plus/icons-vue';
import { knowledgeApi } from '@/api/knowledge';
import { coursesApi } from '@/api/courses';
import { systemApi } from '@/api/system';
import { apiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import StatusTag from '@/components/StatusTag.vue';
import EmptyBlock from '@/components/EmptyBlock.vue';
import { fromNow, truncate } from '@/utils/format';
import type { Course, Entity, EntityDetail, Ontology, Relation, ReviewStatus } from '@/types';

const auth = useAuthStore();
const activeTab = ref<'entities' | 'relations'>('entities');
const ontology = ref<Ontology | null>(null);
const courses = ref<Course[]>([]);
const loading = ref(false);
const reviewing = ref(false);
const saving = ref(false);

const entities = ref<Entity[]>([]);
const relations = ref<Relation[]>([]);
const entityCounts = reactive<Record<ReviewStatus, number>>({ pending: 0, approved: 0, rejected: 0 });
const relationCounts = reactive<Record<ReviewStatus, number>>({ pending: 0, approved: 0, rejected: 0 });
const entityPage = reactive({ page: 1, total: 0 });
const relationPage = reactive({ page: 1, total: 0 });
const entityFilters = reactive<{ status: ReviewStatus | ''; type: string; q: string; courseId: string }>({
  status: '',
  type: '',
  q: '',
  courseId: '',
});
const relationFilters = reactive<{ status: ReviewStatus | ''; type: string; q: string; courseId: string }>({
  status: '',
  type: '',
  q: '',
  courseId: '',
});
const selection = ref<Array<Entity | Relation>>([]);

const statusFilter = computed<ReviewStatus | ''>({
  get: () => (activeTab.value === 'entities' ? entityFilters.status : relationFilters.status),
  set: (value) => {
    if (activeTab.value === 'entities') entityFilters.status = value;
    else relationFilters.status = value;
  },
});
const courseFilter = computed<string>({
  get: () => (activeTab.value === 'entities' ? entityFilters.courseId : relationFilters.courseId),
  set: (value) => {
    if (activeTab.value === 'entities') entityFilters.courseId = value;
    else relationFilters.courseId = value;
  },
});
const queryFilter = computed<string>({
  get: () => (activeTab.value === 'entities' ? entityFilters.q : relationFilters.q),
  set: (value) => {
    if (activeTab.value === 'entities') entityFilters.q = value;
    else relationFilters.q = value;
  },
});
const currentPage = computed<number>({
  get: () => (activeTab.value === 'entities' ? entityPage.page : relationPage.page),
  set: (value) => {
    if (activeTab.value === 'entities') entityPage.page = value;
    else relationPage.page = value;
  },
});

const detailVisible = ref(false);
const detailLoading = ref(false);
const detail = ref<EntityDetail | null>(null);

const entityDialogVisible = ref(false);
const entityEditingId = ref('');
const entityFormRef = ref<FormInstance>();
const entityForm = reactive({
  name: '',
  type: 'CONCEPT',
  description: '',
  status: 'approved' as ReviewStatus,
});
const entityRules: FormRules = {
  name: [
    { required: true, message: '请输入实体名称', trigger: 'blur' },
    { min: 2, max: 150, message: '长度需在 2-150 字符之间', trigger: 'blur' },
  ],
  type: [{ required: true, message: '请选择实体类型', trigger: 'change' }],
};

const relationDialogVisible = ref(false);
const relationFormRef = ref<FormInstance>();
const relationForm = reactive({
  sourceEntityId: '',
  targetEntityId: '',
  type: 'RELATED_TO',
  confidence: 0.9,
});
const relationRules: FormRules = {
  sourceEntityId: [{ required: true, message: '请选择源实体', trigger: 'change' }],
  targetEntityId: [{ required: true, message: '请选择目标实体', trigger: 'change' }],
  type: [{ required: true, message: '请选择关系类型', trigger: 'change' }],
};
const entityOptions = ref<Entity[]>([]);
const entityOptionsLoading = ref(false);

const typeColorMap = computed(() => new Map((ontology.value?.entityTypes ?? []).map((item) => [item.value, item.color])));
const relationColorMap = computed(() => new Map((ontology.value?.relationTypes ?? []).map((item) => [item.value, item.color])));

function typeLabel(type: string) {
  return ontology.value?.entityTypes.find((item) => item.value === type)?.label ?? type;
}
function typeColor(type: string) {
  return typeColorMap.value.get(type) ?? '#64748b';
}
function relationLabel(type: string) {
  return ontology.value?.relationTypes.find((item) => item.value === type)?.label ?? type;
}
function relationColor(type: string) {
  return relationColorMap.value.get(type) ?? '#94a3b8';
}
function sourceLabel(source: string) {
  return ({ heuristic: '启发式', llm: '大模型', manual: '人工' } as Record<string, string>)[source] ?? source;
}

async function loadEntities(page = entityPage.page) {
  loading.value = true;
  entityPage.page = page;
  try {
    const result = await knowledgeApi.entities({
      page,
      pageSize: 20,
      status: entityFilters.status || undefined,
      type: entityFilters.type || undefined,
      q: entityFilters.q || undefined,
      courseId: entityFilters.courseId || undefined,
    });
    entities.value = result.items;
    entityPage.total = result.pagination.total;
    Object.assign(entityCounts, { pending: 0, approved: 0, rejected: 0, ...(result.counts ?? {}) });
  } catch (error) {
    ElMessage.error(apiError(error, '实体列表加载失败'));
  } finally {
    loading.value = false;
  }
}

async function loadRelations(page = relationPage.page) {
  loading.value = true;
  relationPage.page = page;
  try {
    const result = await knowledgeApi.relations({
      page,
      pageSize: 20,
      status: relationFilters.status || undefined,
      type: relationFilters.type || undefined,
      q: relationFilters.q || undefined,
      courseId: relationFilters.courseId || undefined,
    });
    relations.value = result.items;
    relationPage.total = result.pagination.total;
    Object.assign(relationCounts, { pending: 0, approved: 0, rejected: 0, ...(result.counts ?? {}) });
  } catch (error) {
    ElMessage.error(apiError(error, '关系列表加载失败'));
  } finally {
    loading.value = false;
  }
}

function onTabChange() {
  clearSelection();
  if (activeTab.value === 'entities') loadEntities(1);
  else loadRelations(1);
}

function onFilterChange() {
  if (activeTab.value === 'entities') loadEntities(1);
  else loadRelations(1);
}

function onPageChange(page: number) {
  if (activeTab.value === 'entities') loadEntities(page);
  else loadRelations(page);
}

function onSelectionChange(rows: Array<Entity | Relation>) {
  selection.value = rows;
}
function clearSelection() {
  selection.value = [];
}

async function bulkReview(status: ReviewStatus) {
  if (!selection.value.length) return;
  reviewing.value = true;
  try {
    const ids = selection.value.map((item) => item.id);
    if (activeTab.value === 'entities') await knowledgeApi.reviewEntities(ids, status);
    else await knowledgeApi.reviewRelations(ids, status);
    ElMessage.success(status === 'approved' ? `已通过 ${ids.length} 项` : `已拒绝 ${ids.length} 项`);
    clearSelection();
    await reloadAll();
  } catch (error) {
    ElMessage.error(apiError(error, '批量审核失败'));
  } finally {
    reviewing.value = false;
  }
}

async function reviewOne(kind: 'entities' | 'relations', id: string, status: ReviewStatus) {
  try {
    if (kind === 'entities') await knowledgeApi.reviewEntities([id], status);
    else await knowledgeApi.reviewRelations([id], status);
    ElMessage.success(status === 'approved' ? '已通过' : '已拒绝');
    await reloadAll();
    if (detailVisible.value && detail.value?.entity.id === id) detail.value = await knowledgeApi.entity(id);
  } catch (error) {
    ElMessage.error(apiError(error, '审核失败'));
  }
}

async function reloadAll() {
  await Promise.all([loadEntities(), loadRelations()]);
}

async function openEntity(row: Entity) {
  detailVisible.value = true;
  detailLoading.value = true;
  try {
    detail.value = await knowledgeApi.entity(row.id);
  } catch (error) {
    ElMessage.error(apiError(error, '实体详情加载失败'));
  } finally {
    detailLoading.value = false;
  }
}

function openEntityDialog(row?: Entity) {
  entityEditingId.value = row?.id ?? '';
  Object.assign(entityForm, {
    name: row?.name ?? '',
    type: row?.type ?? 'CONCEPT',
    description: row?.description ?? '',
    status: row?.status ?? 'approved',
  });
  entityDialogVisible.value = true;
}

async function saveEntity() {
  if (!entityFormRef.value) return;
  const valid = await entityFormRef.value.validate().catch(() => false);
  if (!valid) return;
  saving.value = true;
  try {
    if (entityEditingId.value) {
      await knowledgeApi.updateEntity(entityEditingId.value, {
        name: entityForm.name,
        type: entityForm.type,
        description: entityForm.description,
        status: entityForm.status,
      });
      ElMessage.success('实体已更新');
    } else {
      await knowledgeApi.createEntity({
        name: entityForm.name,
        type: entityForm.type,
        description: entityForm.description || undefined,
      });
      ElMessage.success('实体已创建');
    }
    entityDialogVisible.value = false;
    await reloadAll();
  } catch (error) {
    ElMessage.error(apiError(error, '保存实体失败'));
  } finally {
    saving.value = false;
  }
}

async function removeEntity(row: Entity) {
  try {
    await ElMessageBox.confirm(`确认删除实体「${row.name}」？关联关系与分块出处将一并清理。`, '删除实体', {
      type: 'warning',
      confirmButtonText: '删除',
    });
    await knowledgeApi.deleteEntity(row.id);
    ElMessage.success('实体已删除');
    await reloadAll();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(apiError(error, '删除失败'));
  }
}

function openRelationDialog() {
  Object.assign(relationForm, { sourceEntityId: '', targetEntityId: '', type: 'RELATED_TO', confidence: 0.9 });
  relationDialogVisible.value = true;
  loadEntityOptions('');
}

async function loadEntityOptions(query: string) {
  entityOptionsLoading.value = true;
  try {
    const result = await knowledgeApi.entities({ page: 1, pageSize: 100, status: 'approved', q: query || undefined });
    entityOptions.value = result.items;
  } catch {
    entityOptions.value = [];
  } finally {
    entityOptionsLoading.value = false;
  }
}

async function saveRelation() {
  if (!relationFormRef.value) return;
  const valid = await relationFormRef.value.validate().catch(() => false);
  if (!valid) return;
  saving.value = true;
  try {
    await knowledgeApi.createRelation({
      sourceEntityId: relationForm.sourceEntityId,
      targetEntityId: relationForm.targetEntityId,
      type: relationForm.type,
      confidence: relationForm.confidence,
    });
    ElMessage.success('关系已创建');
    relationDialogVisible.value = false;
    await reloadAll();
  } catch (error) {
    ElMessage.error(apiError(error, '创建关系失败'));
  } finally {
    saving.value = false;
  }
}

async function bootstrap() {
  try {
    const [ontologyData, coursePage] = await Promise.all([systemApi.ontology(), coursesApi.list({ page: 1, pageSize: 100 })]);
    ontology.value = ontologyData;
    courses.value = coursePage.items;
  } catch (error) {
    ElMessage.error(apiError(error, '基础数据加载失败'));
  }
  await reloadAll();
}

onMounted(bootstrap);
</script>
