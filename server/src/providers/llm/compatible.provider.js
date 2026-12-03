import axios from 'axios';
import { observeLlm } from '../../middleware/metrics.js';
import { EXTRACTION_SYSTEM_PROMPT, QA_SYSTEM_PROMPT, parseJsonObject } from '../../domain/extraction.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * OpenAI 兼容的 Chat Completions 适配器（火山方舟 / OpenAI / 其他兼容网关）。
 * 统一超时、重试、指标与错误收敛；密钥只从环境变量注入。
 */
export function createCompatibleProvider({ name, baseUrl, apiKey, model, timeoutMs, maxRetries, logger }) {
  async function chat({ messages, temperature = 0.2, maxTokens = 1024, jsonMode = false }) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const started = Date.now();
      try {
        const response = await axios.post(
          `${baseUrl.replace(/\/$/, '')}/chat/completions`,
          {
            model,
            messages,
            temperature,
            max_tokens: maxTokens,
            ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
          },
          {
            timeout: timeoutMs,
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          },
        );
        observeLlm(name, 'chat', 'success', Date.now() - started);
        return response.data.choices?.[0]?.message?.content ?? '';
      } catch (error) {
        lastError = error;
        observeLlm(name, 'chat', 'error', Date.now() - started);
        const status = error.response?.status;
        const retryable = !status || status === 429 || status >= 500;
        logger.warn({ provider: name, attempt, status, message: error.message }, 'llm call failed');
        if (!retryable || attempt === maxRetries) break;
        await sleep(Math.min(8000, 500 * 2 ** attempt));
      }
    }
    throw lastError;
  }

  return {
    name,
    async extractKnowledge(text, { courseTitle } = {}) {
      const content = await chat({
        messages: [
          { role: 'system', content: EXTRACTION_SYSTEM_PROMPT },
          {
            role: 'user',
            content: `课程：${courseTitle ?? '人工智能基础'}\n讲义片段：\n${text}`,
          },
        ],
        temperature: 0.1,
        maxTokens: 1200,
        jsonMode: true,
      });
      return parseJsonObject(content);
    },

    async answerQuestion(question, { chunks, graphContext }) {
      const context = {
        courseMaterials: chunks.map((chunk, index) => ({
          index: index + 1,
          course: chunk.courseTitle,
          document: chunk.documentFilename,
          page: chunk.pageNo,
          text: chunk.text.slice(0, 900),
        })),
        graphFacts: graphContext.map((fact) => ({
          source: fact.source.name,
          relation: fact.type,
          target: fact.target.name,
        })),
      };
      return chat({
        messages: [
          { role: 'system', content: QA_SYSTEM_PROMPT },
          {
            role: 'user',
            content: `【课程资料与图谱事实】\n${JSON.stringify(context)}\n\n【学生问题】\n${question}`,
          },
        ],
        temperature: 0.2,
        maxTokens: 900,
      });
    },

    async health() {
      return { ok: Boolean(apiKey && model), provider: name, model };
    },
  };
}
