import { logger } from '../../core/logger.js';
import { createCompatibleProvider } from './compatible.provider.js';
import { createMockProvider } from './mock.provider.js';

export function createLlmProvider(llmConfig) {
  if (llmConfig.provider === 'mock') return createMockProvider();

  if (!llmConfig.apiKey || !llmConfig.model) {
    logger.warn({ provider: llmConfig.provider }, 'LLM 未配置密钥或模型，自动降级为 mock 模式');
    return createMockProvider();
  }

  return createCompatibleProvider({
    name: llmConfig.provider,
    baseUrl: llmConfig.baseUrl,
    apiKey: llmConfig.apiKey,
    model: llmConfig.model,
    timeoutMs: llmConfig.timeoutMs,
    maxRetries: llmConfig.maxRetries,
    logger,
  });
}
