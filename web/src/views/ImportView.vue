<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">导入中心</div>
        <div class="page-desc">语料先落 PostgreSQL 事实源，再由后台任务抽取知识、审核后投影到 Neo4j。所有任务可观测、可重试。</div>
      </div>
      <div class="page-actions">
        <el-button :icon="Refresh" :loading="jobsLoading" @click="loadJobs">刷新任务</el-button>
        <el-button type="primary" plain :icon="MagicStick" :loading="extracting" @click="createExtraction">
          投递抽取任务
        </el-button>
      </div>
    </div>

    <div class="grid two-col">
      <div class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">上传课程语料</div>
            <div class="panel-sub">支持课程语料 JSON 数组、documents 包装、TXT / Markdown</div>
          </div>
          <span class="chip">单文件</span>
        </div>
        <div class="panel-pad">
          <el-upload
            drag
            :auto-upload="false"
            :limit="1"
            accept=".json,.txt,.md"
            :file-list="fileList"
            :on-change="onFileChange"
            :on-remove="onFileRemove"
            :on-exceed="onExceed"
          >
            <el-icon class="el-icon--upload"><UploadFilled /></el-icon>
            <div class="el-upload__text">拖拽文件到此处，或 <em>点击选择</em></div>
            <template #tip>
              <div class="el-upload__tip">JSON 解析器兼容原项目语料结构；单文件不超过 50MB</div>
            </template>
          </el-upload>

          <el-form label-position="top" style="margin-top: 18px">
            <el-row :gutter="14">
              <el-col :span="12">
                <el-form-item label="课程名称（可选）">
                  <el-input v-model="form.courseTitle" placeholder="默认取语料首文档标题" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="课程编码（可选）">
                  <el-input v-model="form.courseCode" placeholder="如 AI-BASICS" />
                </el-form-item>
              </el-col>
            </el-row>
            <el-form-item label="课程描述（可选）">
              <el-input v-model="form.courseDescription" type="textarea" :rows="2" placeholder="课程范围、教材与适用对象" />
            </el-form-item>
          </el-form>

          <el-button type="primary" :loading="uploading" :icon="Upload" style="width: 100%" @click="submitUpload">
            提交导入任务
          </el-button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">知识抽取</div>
            <div class="panel-sub">按课程投递抽取任务，已抽取分块不会重复调用模型</div>
          </div>
          <span class="chip green">队列自动执行</span>
        </div>
        <div class="panel-pad">
          <el-form label-position="top">
            <el-form-item label="目标课程">
              <el-select v-model="extractionCourseId" placeholder="选择课程" style="width: 100%">
                <el-option v-for="course in courses" :key="course.id" :label="`${course.title}（${course.chunkCount ?? 0} 分块）`" :value="course.id" />
              </el-select>
            </el-form-item>
          </el-form>
          <el-button type="primary" plain :icon="MagicStick" :loading="extracting" style="width: 100%" @click="createExtraction">
            创建抽取任务
          </el-button>

          <div class="quote" style="margin-top: 18px; font-size: 12.5px">
            抽取采用 Provider 抽象：配置 Ark / OpenAI 兼容模型走真实 LLM；离线演示使用启发式 Provider。
            候选实体与关系会进入「实体审核」，通过后才同步 Neo4j。
          </div>

          <div class="detail-block" style="margin-top: 18px; margin-bottom: 0">
            <div class="detail-label">处理链路</div>
            <div class="legend" style="margin-top: 10px; gap: 10px">
              <span class="chip gray">1 语料解析</span>
              <span class="chip gray">2 分块入库</span>
              <span class="chip gray">3 知识抽取</span>
              <span class="chip gray">4 人工审核</span>
              <span class="chip green">5 图谱投影</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="panel mt-16">
      <div class="panel-head">
        <div>
          <div class="panel-title">任务队列</div>
          <div class="panel-sub">PostgreSQL 行锁 + SKIP LOCKED 的任务队列，无需额外消息中间件</div>
        </div>
        <div style="display: flex; gap: 8px; align-items: center">
          <el-select v-model="jobFilters.type" clearable placeholder="任务类型" size="small" style="width: 120px" @change="loadJobs(1)">
            <el-option label="语料导入" value="corpus" />
            <el-option label="知识抽取" value="extraction" />
          </el-select>
          <el-select v-model="jobFilters.status" clearable placeholder="任务状态" size="small" style="width: 120px" @change="loadJobs(1)">
            <el-option label="排队中" value="queued" />
            <el-option label="执行中" value="running" />
            <el-option label="已完成" value="succeeded" />
            <el-option label="部分成功" value="partial" />
            <el-option label="失败" value="failed" />
          </el-select>
        </div>
      </div>

      <el-table v-loading="jobsLoading" :data="jobs" style="width: 100%">
        <el-table-column label="任务" width="110">
          <template #default="{ row }">
            <span class="chip gray">{{ row.type === 'corpus' ? '语料导入' : '知识抽取' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }"><StatusTag :status="row.status" /></template>
        </el-table-column>
        <el-table-column label="进度" min-width="220">
          <template #default="{ row }">
            <div style="display: flex; align-items: center; gap: 10px">
              <el-progress
                :percentage="percent(row.processed, row.total)"
                :status="row.status === 'failed' ? 'exception' : row.status === 'succeeded' ? 'success' : undefined"
                :stroke-width="6"
                style="flex: 1"
              />
              <span class="muted" style="font-size: 11.5px; white-space: nowrap">{{ row.processed }}/{{ row.total }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="失败" width="70" align="center">
          <template #default="{ row }">
            <span :style="{ color: row.failed ? '#dc2626' : '#94a3b8' }">{{ row.failed }}</span>
          </template>
        </el-table-column>
        <el-table-column label="创建时间" width="160">
          <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="160" fixed="right">
          <template #default="{ row }">
            <el-button text type="primary" @click="showJob(row)">详情</el-button>
            <el-button
              v-if="row.status === 'failed' || row.status === 'partial'"
              text
              type="warning"
              :loading="retryingId === row.id"
              @click="retry(row)"
            >
              重试
            </el-button>
          </template>
        </el-table-column>
        <template #empty><EmptyBlock text="暂无导入任务" hint="上传语料或创建抽取任务后会出现在这里" /></template>
      </el-table>

      <div class="table-footer">
        <el-pagination
          v-model:current-page="jobPagination.page"
          :page-size="jobPagination.pageSize"
          :total="jobPagination.total"
          layout="total, prev, pager, next"
          @current-change="loadJobs"
        />
      </div>
    </div>

    <el-dialog v-model="jobDialogVisible" title="任务详情" width="640px">
      <div v-if="currentJob">
        <div style="display: flex; gap: 8px; align-items: center; margin-bottom: 16px">
          <span class="chip gray">{{ currentJob.type === 'corpus' ? '语料导入' : '知识抽取' }}</span>
          <StatusTag :status="currentJob.status" />
          <span class="muted" style="font-size: 12px">尝试 {{ currentJob.attempts }} 次 · 耗时 {{ duration }}</span>
        </div>
        <div class="detail-block">
          <div class="detail-label">任务 ID</div>
          <div class="detail-value mono-id">{{ currentJob.id }}</div>
        </div>
        <div class="detail-block" style="display: flex; gap: 36px">
          <div><div class="detail-label">总量</div><div class="detail-value">{{ currentJob.total }}</div></div>
          <div><div class="detail-label">已处理</div><div class="detail-value">{{ currentJob.processed }}</div></div>
          <div><div class="detail-label">失败</div><div class="detail-value">{{ currentJob.failed }}</div></div>
        </div>
        <div class="detail-block">
          <div class="detail-label">Payload</div>
          <pre style="background: #f8fafc; padding: 12px; border-radius: 8px; font-size: 11.5px; overflow: auto">{{ JSON.stringify(currentJob.payload, null, 2) }}</pre>
        </div>
        <div v-if="currentJob.error" class="detail-block">
          <div class="detail-label">错误信息</div>
          <el-alert type="error" :closable="false" :title="currentJob.error" show-icon />
        </div>
        <div class="detail-block" style="margin-bottom: 0">
          <div class="detail-label">时间线</div>
          <div class="detail-value" style="font-size: 12.5px">
            创建 {{ formatDateTime(currentJob.createdAt) }} · 开始 {{ formatDateTime(currentJob.startedAt) }} · 结束 {{ formatDateTime(currentJob.finishedAt) }}
          </div>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { ElMessage, type UploadFile, type UploadFiles } from 'element-plus';
import { MagicStick, Refresh, Upload, UploadFilled } from '@element-plus/icons-vue';
import { importsApi } from '@/api/imports';
import { coursesApi } from '@/api/courses';
import { apiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import StatusTag from '@/components/StatusTag.vue';
import EmptyBlock from '@/components/EmptyBlock.vue';
import { formatDateTime, percent } from '@/utils/format';
import type { Course, ImportJob } from '@/types';

const auth = useAuthStore();
const courses = ref<Course[]>([]);
const fileList = ref<UploadFiles>([]);
const selectedFile = ref<File | null>(null);
const form = reactive({ courseTitle: '', courseCode: '', courseDescription: '' });
const uploading = ref(false);
const extracting = ref(false);
const extractionCourseId = ref('');

const jobs = ref<ImportJob[]>([]);
const jobsLoading = ref(false);
const jobFilters = reactive({ type: '', status: '' });
const jobPagination = reactive({ page: 1, pageSize: 20, total: 0 });
const retryingId = ref('');
const jobDialogVisible = ref(false);
const currentJob = ref<ImportJob | null>(null);

let pollTimer: ReturnType<typeof setInterval> | null = null;

const duration = computed(() => {
  if (!currentJob.value?.startedAt) return '—';
  const end = currentJob.value.finishedAt ? new Date(currentJob.value.finishedAt) : new Date();
  const seconds = Math.max(0, Math.round((end.getTime() - new Date(currentJob.value.startedAt).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
});

function onFileChange(file: UploadFile, files: UploadFiles) {
  selectedFile.value = file.raw ?? null;
  fileList.value = files.slice(-1);
}
function onFileRemove() {
  selectedFile.value = null;
  fileList.value = [];
}
function onExceed(files: File[]) {
  const file = files[0];
  if (!file) return;
  selectedFile.value = file;
  fileList.value = [{ name: file.name, size: file.size } as UploadFile];
}

async function submitUpload() {
  if (!selectedFile.value) return ElMessage.warning('请先选择语料文件');
  uploading.value = true;
  try {
    const job = await importsApi.uploadCorpus({
      file: selectedFile.value,
      courseTitle: form.courseTitle || undefined,
      courseCode: form.courseCode || undefined,
      courseDescription: form.courseDescription || undefined,
    });
    ElMessage.success('导入任务已创建，后台队列将自动执行');
    fileList.value = [];
    selectedFile.value = null;
    Object.assign(form, { courseTitle: '', courseCode: '', courseDescription: '' });
    await Promise.all([loadJobs(1), loadCourses()]);
    currentJob.value = job;
  } catch (error) {
    ElMessage.error(apiError(error, '创建导入任务失败'));
  } finally {
    uploading.value = false;
  }
}

async function createExtraction() {
  extracting.value = true;
  try {
    const job = await importsApi.createExtraction(extractionCourseId.value || null);
    ElMessage.success('抽取任务已投递');
    await loadJobs(1);
    currentJob.value = job;
  } catch (error) {
    ElMessage.error(apiError(error, '创建抽取任务失败'));
  } finally {
    extracting.value = false;
  }
}

async function loadJobs(page = jobPagination.page) {
  jobsLoading.value = true;
  jobPagination.page = page;
  try {
    const result = await importsApi.jobs({
      page,
      pageSize: jobPagination.pageSize,
      type: jobFilters.type || undefined,
      status: jobFilters.status || undefined,
    });
    jobs.value = result.items;
    Object.assign(jobPagination, result.pagination);
  } catch (error) {
    ElMessage.error(apiError(error, '任务列表加载失败'));
  } finally {
    jobsLoading.value = false;
  }
}

async function loadCourses() {
  try {
    const page = await coursesApi.list({ page: 1, pageSize: 100 });
    courses.value = page.items;
  } catch (error) {
    ElMessage.error(apiError(error, '课程列表加载失败'));
  }
}

async function showJob(job: ImportJob) {
  try {
    currentJob.value = await importsApi.job(job.id);
    jobDialogVisible.value = true;
  } catch (error) {
    ElMessage.error(apiError(error, '任务详情加载失败'));
  }
}

async function retry(job: ImportJob) {
  retryingId.value = job.id;
  try {
    await importsApi.retry(job.id);
    ElMessage.success('任务已重新入队');
    await loadJobs();
  } catch (error) {
    ElMessage.error(apiError(error, '任务重试失败'));
  } finally {
    retryingId.value = '';
  }
}

function startPolling() {
  pollTimer = setInterval(() => {
    if (jobs.value.some((job) => job.status === 'queued' || job.status === 'running')) {
      loadJobs();
      if (currentJob.value) {
        importsApi.job(currentJob.value.id).then((job) => (currentJob.value = job)).catch(() => {});
      }
    }
  }, 5000);
}

onMounted(async () => {
  await Promise.all([loadCourses(), loadJobs(1)]);
  startPolling();
});
onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer);
});
</script>
