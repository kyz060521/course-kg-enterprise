<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">课程管理</div>
        <div class="page-desc">维护课程元数据与语料分块；知识抽取以课程为单位投递后台任务。</div>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
        <el-button v-if="auth.canEdit" type="primary" :icon="Plus" @click="openCreate">新建课程</el-button>
      </div>
    </div>

    <div class="panel">
      <div class="filters">
        <el-input v-model="query" placeholder="搜索课程名称或编码" clearable :prefix-icon="Search" style="width: 260px" @keyup.enter="load" />
        <el-button :icon="Search" @click="load">查询</el-button>
        <div class="spacer"></div>
        <span class="chip gray">共 {{ pagination.total }} 门课程</span>
      </div>

      <el-table v-loading="loading" :data="courses" style="width: 100%">
        <el-table-column label="课程" min-width="230">
          <template #default="{ row }">
            <div style="display: flex; align-items: center; gap: 10px">
              <div class="stat-icon" style="width: 36px; height: 36px; font-size: 16px; background: #eff6ff; color: #2563eb">
                <el-icon><Reading /></el-icon>
              </div>
              <div>
                <div style="font-weight: 650">{{ row.title }}</div>
                <div class="muted" style="font-size: 11.5px">{{ row.code }}</div>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="描述" min-width="260" show-overflow-tooltip>
          <template #default="{ row }">{{ row.description || '—' }}</template>
        </el-table-column>
        <el-table-column label="分块" width="90" align="center">
          <template #default="{ row }"><span class="chip">{{ row.chunkCount ?? 0 }}</span></template>
        </el-table-column>
        <el-table-column label="来源文件" min-width="150" show-overflow-tooltip>
          <template #default="{ row }">{{ row.sourceFilename || '—' }}</template>
        </el-table-column>
        <el-table-column label="创建时间" width="160">
          <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" @click="openDetail(row)">详情</el-button>
            <el-button v-if="auth.canEdit" text type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button
              v-if="auth.canEdit"
              text
              type="success"
              :loading="extractingId === row.id"
              @click="runExtraction(row)"
            >
              抽取知识
            </el-button>
            <el-button v-if="auth.isAdmin" text type="danger" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
        <template #empty><EmptyBlock text="暂无课程，请先导入语料" /></template>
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

    <el-dialog v-model="dialogVisible" :title="editing ? '编辑课程' : '新建课程'" width="480px" destroy-on-close>
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item label="课程编码" prop="code">
          <el-input v-model="form.code" placeholder="如 AI-BASICS，仅字母、数字、下划线、短横线" :disabled="Boolean(editing)" />
        </el-form-item>
        <el-form-item label="课程名称" prop="title">
          <el-input v-model="form.title" placeholder="如 人工智能基础" />
        </el-form-item>
        <el-form-item label="课程描述" prop="description">
          <el-input v-model="form.description" type="textarea" :rows="3" placeholder="课程范围、教材与章节说明" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="detailVisible" :title="detail?.title ?? '课程详情'" size="720px" destroy-on-close>
      <template v-if="detail">
        <div class="detail-block">
          <div class="detail-label">课程编码</div>
          <div class="detail-value mono">{{ detail.code }}</div>
        </div>
        <div class="detail-block">
          <div class="detail-label">描述</div>
          <div class="detail-value">{{ detail.description || '暂无描述' }}</div>
        </div>
        <div class="detail-block" style="display: flex; gap: 32px">
          <div>
            <div class="detail-label">语料分块</div>
            <div class="detail-value">{{ detail.chunkCount ?? 0 }}</div>
          </div>
          <div>
            <div class="detail-label">来源文件</div>
            <div class="detail-value">{{ detail.sourceFilename || '—' }}</div>
          </div>
          <div>
            <div class="detail-label">创建时间</div>
            <div class="detail-value">{{ formatDateTime(detail.createdAt) }}</div>
          </div>
        </div>

        <div class="panel" style="box-shadow: none">
          <div class="panel-head">
            <div>
              <div class="panel-title">语料分块</div>
              <div class="panel-sub">来自讲义 PDF 的逐页文本，已按内容哈希去重</div>
            </div>
            <div style="display: flex; gap: 8px">
              <el-input
                v-model="chunkQuery"
                placeholder="搜索分块文本"
                clearable
                size="small"
                :prefix-icon="Search"
                style="width: 190px"
                @keyup.enter="loadChunks(1)"
                @clear="loadChunks(1)"
              />
              <el-button v-if="auth.canEdit" size="small" type="primary" :loading="extractingId === detail.id" @click="runExtraction(detail)">
                抽取知识
              </el-button>
            </div>
          </div>
          <el-table v-loading="chunksLoading" :data="chunks" size="small" max-height="430">
            <el-table-column label="页码" prop="pageNo" width="66" align="center" />
            <el-table-column label="文档" prop="documentFilename" width="92" show-overflow-tooltip />
            <el-table-column label="文本" min-width="330">
              <template #default="{ row }">
                <el-popover placement="left" width="560" trigger="click">
                  <template #reference>
                    <span style="cursor: pointer; line-height: 1.55">{{ truncate(row.text, 90) }}</span>
                  </template>
                  <div style="max-height: 340px; overflow-y: auto; white-space: pre-wrap; line-height: 1.7; font-size: 12.5px">
                    {{ row.text }}
                  </div>
                </el-popover>
              </template>
            </el-table-column>
            <el-table-column label="抽取" width="92" align="center">
              <template #default="{ row }">
                <span v-if="row.extractedAt" class="chip green">已抽取</span>
                <span v-else class="chip gray">待抽取</span>
              </template>
            </el-table-column>
          </el-table>
          <div class="table-footer">
            <el-pagination
              v-model:current-page="chunkPagination.page"
              :page-size="chunkPagination.pageSize"
              :total="chunkPagination.total"
              layout="total, prev, pager, next"
              small
              @current-change="loadChunks"
            />
          </div>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus';
import { Plus, Reading, Refresh, Search } from '@element-plus/icons-vue';
import { coursesApi } from '@/api/courses';
import { apiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import EmptyBlock from '@/components/EmptyBlock.vue';
import { formatDateTime, truncate } from '@/utils/format';
import type { Chunk, Course } from '@/types';

const auth = useAuthStore();
const courses = ref<Course[]>([]);
const loading = ref(false);
const query = ref('');
const pagination = reactive({ page: 1, pageSize: 20, total: 0 });
const dialogVisible = ref(false);
const editing = ref<Course | null>(null);
const saving = ref(false);
const formRef = ref<FormInstance>();
const form = reactive({ code: '', title: '', description: '' });
const rules: FormRules = {
  code: [
    { required: true, message: '请输入课程编码', trigger: 'blur' },
    { pattern: /^[A-Za-z0-9_-]{2,64}$/, message: '仅支持字母、数字、下划线与短横线，2-64 位', trigger: 'blur' },
  ],
  title: [{ required: true, message: '请输入课程名称', trigger: 'blur' }],
};
const extractingId = ref('');

const detailVisible = ref(false);
const detail = ref<Course | null>(null);
const chunks = ref<Chunk[]>([]);
const chunksLoading = ref(false);
const chunkQuery = ref('');
const chunkPagination = reactive({ page: 1, pageSize: 10, total: 0 });

async function load() {
  loading.value = true;
  try {
    const page = await coursesApi.list({ page: pagination.page, pageSize: pagination.pageSize, q: query.value || undefined });
    courses.value = page.items;
    Object.assign(pagination, page.pagination);
  } catch (error) {
    ElMessage.error(apiError(error, '课程列表加载失败'));
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editing.value = null;
  Object.assign(form, { code: '', title: '', description: '' });
  dialogVisible.value = true;
}

function openEdit(course: Course) {
  editing.value = course;
  Object.assign(form, { code: course.code, title: course.title, description: course.description ?? '' });
  dialogVisible.value = true;
}

async function save() {
  if (!formRef.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  saving.value = true;
  try {
    if (editing.value) {
      await coursesApi.update(editing.value.id, { title: form.title, description: form.description });
      ElMessage.success('课程已更新');
    } else {
      await coursesApi.create({ code: form.code.trim(), title: form.title.trim(), description: form.description || undefined });
      ElMessage.success('课程已创建');
    }
    dialogVisible.value = false;
    await load();
  } catch (error) {
    ElMessage.error(apiError(error, '保存课程失败'));
  } finally {
    saving.value = false;
  }
}

async function remove(course: Course) {
  try {
    await ElMessageBox.confirm(`确认删除课程「${course.title}」？该操作会写入审计日志。`, '删除课程', {
      type: 'warning',
      confirmButtonText: '删除',
    });
    await coursesApi.remove(course.id);
    ElMessage.success('课程已删除');
    await load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(apiError(error, '删除失败'));
  }
}

async function openDetail(course: Course) {
  detail.value = course;
  detailVisible.value = true;
  chunkQuery.value = '';
  await loadChunks(1);
}

async function loadChunks(page = chunkPagination.page) {
  if (!detail.value) return;
  chunksLoading.value = true;
  chunkPagination.page = page;
  try {
    const result = await coursesApi.chunks(detail.value.id, {
      page: chunkPagination.page,
      pageSize: chunkPagination.pageSize,
      q: chunkQuery.value || undefined,
    });
    chunks.value = result.items;
    Object.assign(chunkPagination, result.pagination);
  } catch (error) {
    ElMessage.error(apiError(error, '分块加载失败'));
  } finally {
    chunksLoading.value = false;
  }
}

async function runExtraction(course: Course) {
  extractingId.value = course.id;
  try {
    await coursesApi.extract(course.id);
    ElMessage.success('抽取任务已投递，后台队列将自动执行');
    if (detailVisible.value) await loadChunks(chunkPagination.page);
  } catch (error) {
    ElMessage.error(apiError(error, '创建抽取任务失败'));
  } finally {
    extractingId.value = '';
  }
}

onMounted(load);
</script>
