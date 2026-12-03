<template>
  <div class="login-page">
    <section class="login-hero">
      <div class="login-hero-inner">
        <span class="login-eyebrow"><el-icon><Share /></el-icon> KNOWLEDGE GRAPH · RAG</span>
        <h1 class="login-title">让课程知识<br /><span>可计算、可审核、可追溯</span></h1>
        <p class="login-lead">
          面向课程建设的知识图谱与智能问答平台。以 PostgreSQL 为事实源、Neo4j 为图谱投影，
          内置实体审核、任务队列、引用溯源与审计留痕，达到企业级交付标准。
        </p>
        <div class="login-points">
          <div class="login-point">
            <div class="login-point-icon"><el-icon><Aim /></el-icon></div>
            <div>
              <div class="login-point-title">可信知识抽取</div>
              <div class="login-point-desc">LLM 候选经 Zod 收敛、置信度分级与人工审核后入图</div>
            </div>
          </div>
          <div class="login-point">
            <div class="login-point-icon"><el-icon><Document /></el-icon></div>
            <div>
              <div class="login-point-title">可溯源问答</div>
              <div class="login-point-desc">BM25 召回 + 图谱实体加权，答案附带页码级引用</div>
            </div>
          </div>
          <div class="login-point">
            <div class="login-point-icon"><el-icon><Lock /></el-icon></div>
            <div>
              <div class="login-point-title">企业安全基线</div>
              <div class="login-point-desc">JWT + RBAC、刷新令牌轮换、限流、审计与统一错误契约</div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="login-form-side">
      <div class="login-card">
        <div class="login-card-title">登录控制台</div>
        <div class="login-card-sub">使用企业账号访问课程图谱资产与运营能力</div>

        <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @keyup.enter="submit">
          <el-form-item label="邮箱" prop="email">
            <el-input v-model="form.email" size="large" placeholder="name@course-kg.local" :prefix-icon="Message" />
          </el-form-item>
          <el-form-item label="密码" prop="password">
            <el-input
              v-model="form.password"
              size="large"
              type="password"
              show-password
              placeholder="请输入密码"
              :prefix-icon="LockIcon"
            />
          </el-form-item>
          <el-button type="primary" size="large" style="width: 100%; margin-top: 8px" :loading="loading" @click="submit">
            进入平台
          </el-button>
        </el-form>

        <div class="login-accounts">
          演示账号（开发环境）<br />
          管理员 <code>admin@course-kg.local</code> / <code>Admin@123456</code><br />
          编辑 <code>editor@course-kg.local</code> / <code>Editor@123456</code>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
import { Message, Lock as LockIcon } from '@element-plus/icons-vue';
import { useAuthStore } from '@/stores/auth';
import { apiError } from '@/api/http';

const router = useRouter();
const route = useRoute();
const auth = useAuthStore();

const formRef = ref<FormInstance>();
const loading = ref(false);
const form = reactive({
  email: 'admin@course-kg.local',
  password: 'Admin@123456',
});

const rules: FormRules = {
  email: [
    { required: true, message: '请输入邮箱', trigger: 'blur' },
    { type: 'email', message: '邮箱格式不正确', trigger: 'blur' },
  ],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
};

async function submit() {
  if (!formRef.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  loading.value = true;
  try {
    await auth.login(form.email.trim(), form.password);
    ElMessage.success('登录成功');
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/';
    router.replace(redirect);
  } catch (error) {
    ElMessage.error(apiError(error, '邮箱或密码不正确'));
  } finally {
    loading.value = false;
  }
}
</script>
