import multer from 'multer';
import path from 'node:path';
import { config } from '../config/index.js';
import { errors } from '../core/errors.js';

const ALLOWED_EXTENSIONS = new Set(['.json', '.txt', '.md']);

const storage = multer.memoryStorage();

export const corpusUpload = multer({
  storage,
  limits: { fileSize: config.upload.maxBytes, files: 1, fields: 10 },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(errors.validation('仅支持 .json / .txt / .md 语料文件'));
      return;
    }
    cb(null, true);
  },
}).single('file');
