<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">智能问答</div>
        <div class="page-desc">检索课程语料并融合图谱事实。每次回答保留页码级引用、命中实体与延迟指标，可审计、可复盘。</div>
      </div>
      <div class="page-actions">
        <el-select v-model="courseId" clearable placeholder="全部课程" style="width: 200px">
          <el-option v-for="course in courses" :key="course.id" :label="course.title" :value="course.id" />
        </el-select>
        <el-select v-model="topK" style="width: 110px">
          <el-option label="召回 3 条" :value="3" />
          <el-option label="召回 5 条" :value="5" />
          <el-option label="召回 8 条" :value="8" />
        </el-select>
      </div>
    </div>

    <div class="qa-layout">
      <section class="panel qa-thread">
        <div ref="messageBox" class="qa-messages">
          <div v-if="messages.length === 0" class="empty" style="margin: auto">
            <div class="empty-icon"><el-icon><ChatDotRound /></el-icon></div>
            <div style="font-size: 16px; font-weight: 650; color: #1e293b">向课程知识库提问</div>
            <div style="margin-top: 6px">答案会附带教材页码与图谱关系，便于核对</div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; margin-top: 22px; max-width: 560px">
              <span v-for="question in suggestions" :key="question" class="suggest-item" style="margin: 0" @click="ask(question)">
                {{ question }}
              </span>
            </div>
          </div>

          <div v-for="(message, index) in messages" :key="index" class="qa-msg" :class="{ user: message.role === 'user' }">
            <div class="qa-avatar">
              <el-icon v-if="message.role === 'user'"><User /></el-icon>
              <el-icon v-else><MagicStick /></el-icon>
            </div>
            <div style="min-width: 0">
              <div class="qa-bubble" :style="message.role === 'assistant' && message.error ? 'background:#fef2f2;color:#b91c1c' : ''">
                {{ message.content }}
              </div>
              <div v-if="message.answer" style="display: flex; gap: 8px; flex-wrap: wrap; margin-top: 7px; align-items: center">
                <StatusTag :status="message.answer.status" />
                <span class="chip gray">{{ message.answer.citations.length }} 条引用</span>
                <span class="chip gray">{{ message.answer.latencyMs }} ms</span>
                <span class="chip green">{{ message.answer.provider }}</span>
                <el-button text type="primary" style="padding: 0 4px; height: 22px" @click="activeAnswer = message.answer">
                  查看依据
                </el-button>
              </div>
            </div>
          </div>

          <div v-if="asking" class="qa-msg">
            <div class="qa-avatar"><el-icon><MagicStick /></el-icon></div>
            <div class="qa-bubble" style="display: flex; align-items: center; gap: 8px">
              <el-icon class="is-loading"><Loading /></el-icon>
              正在检索课程语料与图谱事实…
            </div>
          </div>
        </div>

        <div class="qa-compose">
          <textarea
            v-model="question"
            class="qa-input"
            rows="2"
            maxlength="2000"
            placeholder="例如：什么是遗传算法？它和群智能算法有什么关系？（Enter 发送，Shift + Enter 换行）"
            @keydown.enter.exact.prevent="ask()"
          ></textarea>
          <div class="qa-compose-row">
            <span class="muted" style="font-size: 11.5px">回答由检索结果与图谱事实生成，请以引用原文为准</span>
            <el-button type="primary" :icon="Promotion" :loading="asking" :disabled="!question.trim()" @click="ask()">发送</el-button>
          </div>
        </div>
      </section>

      <aside class="panel qa-side">
        <div class="panel-head" style="padding-bottom: 0; border-bottom: none">
          <el-tabs v-model="sideTab" style="width: 100%">
            <el-tab-pane label="引用与图谱" name="evidence" />
            <el-tab-pane label="最近问答" name="history" />
          </el-tabs>
        </div>

        <div v-if="sideTab === 'evidence'" class="qa-side-body">
          <div v-if="activeAnswer">
            <div class="detail-block">
              <div class="detail-label">本次回答 · {{ activeAnswer.latencyMs }} ms</div>
              <div class="quote" style="font-size: 12.5px; max-height: 120px; overflow: auto">{{ truncate(activeAnswer.answer, 220) }}</div>
            </div>
            <div class="detail-block">
              <div class="detail-label">教材引用（{{ activeAnswer.citations.length }}）</div>
              <div v-for="citation in activeAnswer.citations" :key="citation.chunkId" class="citation">
                <div class="citation-head">
                  <span>[{{ citation.index }}] {{ citation.document }} · 第 {{ citation.page }} 页</span>
                  <span>score {{ citation.score.toFixed(2) }}</span>
                </div>
                <div class="citation-text">{{ citation.snippet }}</div>
              </div>
              <div v-if="activeAnswer.citations.length === 0" class="muted" style="font-size: 12.5px">本次未召回教材片段</div>
            </div>
            <div class="detail-block">
              <div class="detail-label">图谱事实（{{ activeAnswer.graphContext.length }}）</div>
              <div v-if="activeAnswer.graphContext.length" class="fact-list">
                <div v-for="fact in activeAnswer.graphContext" :key="fact.id" class="fact-item">
                  <span>{{ fact.source.name }}</span>
                  <span class="chip gray">{{ relationLabel(fact.type) }}</span>
                  <span>{{ fact.target.name }}</span>
                </div>
              </div>
              <div v-else class="muted" style="font-size: 12.5px">未命中图谱关系</div>
            </div>
            <div class="detail-block" style="margin-bottom: 0">
              <div class="detail-label">命中实体（{{ activeAnswer.matchedEntities.length }}）</div>
              <div style="display: flex; gap: 6px; flex-wrap: wrap">
                <span v-for="entity in activeAnswer.matchedEntities" :key="entity.id" class="chip" style="background: #f1f5f9; color: #334155">
                  {{ entity.name }}
                </span>
              </div>
            </div>
          </div>
          <EmptyBlock v-else text="还没有问答记录" hint="发送问题后，这里会展示引用原文与图谱事实" />
        </div>

        <div v-else class="qa-side-body">
          <div v-for="item in history" :key="item.id" class="suggest-item" @click="loadHistoryItem(item)">
            <div style="display: flex; gap: 8px; align-items: center; justify-content: space-between">
              <span style="font-weight: 600; color: #1e293b">{{ truncate(item.question, 28) }}</span>
              <StatusTag :status="item.status" />
            </div>
            <div class="muted" style="font-size: 11px; margin-top: 5px">
              {{ fromNow(item.createdAt) }} · {{ item.latencyMs }} ms · {{ item.provider }}
            </div>
          </div>
          <EmptyBlock v-if="history.length === 0" text="暂无历史问答" />
        </div>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { ChatDotRound, Loading, MagicStick, Promotion, User } from '@element-plus/icons-vue';
import { qaApi } from '@/api/qa';
import { coursesApi } from '@/api/courses';
import { apiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import StatusTag from '@/components/StatusTag.vue';
import EmptyBlock from '@/components/EmptyBlock.vue';
import { fromNow, truncate } from '@/utils/format';
import type { Course, Ontology, QaAnswer, QaHistoryItem } from '@/types';
import { systemApi } from '@/api/system';

interface ThreadMessage {
  role: 'user' | 'assistant';
  content: string;
  answer?: QaAnswer;
  error?: boolean;
}

const auth = useAuthStore();
const courses = ref<Course[]>([]);
const ontology = ref<Ontology | null>(null);
const messages = ref<ThreadMessage[]>([]);
const question = ref('');
const courseId = ref('');
const topK = ref(5);
const asking = ref(false);
const activeAnswer = ref<QaAnswer | null>(null);
const sideTab = ref<'evidence' | 'history'>('evidence');
const history = ref<QaHistoryItem[]>([]);
const messageBox = ref<HTMLDivElement>();

const suggestions = [
  '什么是遗传算法？它和群智能算法有什么关系？',
  '知识图谱与知识表示是什么关系？',
  '群智能算法包含哪些典型方法？',
  '深度学习与神经网络有什么区别？',
];

function relationLabel(type: string) {
  return ontology.value?.relationTypes.find((item) => item.value === type)?.label ?? type;
}

async function ask(preset?: string) {
  const content = (preset ?? question.value).trim();
  if (!content || asking.value) return;
  question.value = '';
  messages.value.push({ role: 'user', content });
  asking.value = true;
  await scrollToBottom();
  try {
    const answer = await qaApi.ask({
      question: content,
      courseId: courseId.value || null,
      topK: topK.value,
    });
    messages.value.push({ role: 'assistant', content: answer.answer, answer });
    activeAnswer.value = answer;
    sideTab.value = 'evidence';
    await loadHistory();
  } catch (error) {
    const message = apiError(error, '问答服务暂不可用');
    messages.value.push({ role: 'assistant', content: message, error: true });
    ElMessage.error(message);
  } finally {
    asking.value = false;
    await scrollToBottom();
  }
}

async function scrollToBottom() {
  await nextTick();
  if (messageBox.value) messageBox.value.scrollTop = messageBox.value.scrollHeight;
}

function loadHistoryItem(item: QaHistoryItem) {
  const answer: QaAnswer = {
    question: item.question,
    answer: item.answer ?? '本次问答未生成答案',
    citations: item.citations ?? [],
    graphContext: [],
    matchedEntities: [],
    status: item.status as QaAnswer['status'],
    latencyMs: item.latencyMs,
    provider: item.provider,
  };
  messages.value = [
    { role: 'user', content: item.question },
    { role: 'assistant', content: answer.answer, answer },
  ];
  activeAnswer.value = answer;
  sideTab.value = 'evidence';
  scrollToBottom();
}

async function loadHistory() {
  try {
    const page = await qaApi.history({ page: 1, pageSize: 20 });
    history.value = page.items;
  } catch {
    history.value = [];
  }
}

async function bootstrap() {
  try {
    const [coursePage, ontologyData] = await Promise.all([coursesApi.list({ page: 1, pageSize: 100 }), systemApi.ontology()]);
    courses.value = coursePage.items;
    ontology.value = ontologyData;
    if (courses.value.length === 1) courseId.value = courses.value[0].id;
  } catch (error) {
    ElMessage.error(apiError(error, '基础数据加载失败'));
  }
  await loadHistory();
}

onMounted(bootstrap);
</script>
