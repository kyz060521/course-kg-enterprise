import pino from 'pino';
import { config } from '../config/index.js';

const redactPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.body.password',
  'password',
  'token',
  'refreshToken',
  'apiKey',
  'llm.apiKey',
  '*.password',
  '*.token',
];

export const logger = pino({
  level: config.logLevel,
  redact: { paths: redactPaths, censor: '[REDACTED]' },
  base: { service: 'course-kg-api', env: config.nodeEnv },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level: (label) => ({ level: label }),
  },
});

export function childLogger(bindings) {
  return logger.child(bindings);
}
