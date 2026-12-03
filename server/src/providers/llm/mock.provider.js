import { truncate } from '../../utils/text.js';

const GLOSSARY = [
  { name: '人工智能', type: 'CONCEPT', aliases: ['Artificial Intelligence', 'AI'] },
  { name: '机器学习', type: 'CONCEPT', aliases: ['Machine Learning'] },
  { name: '深度学习', type: 'CONCEPT', aliases: ['Deep Learning'] },
  { name: '神经网络', type: 'MODEL', aliases: ['Neural Network'] },
  { name: 'BP神经网络', type: 'MODEL', aliases: ['BP Neural Network', 'Back Propagation'] },
  { name: '卷积神经网络', type: 'MODEL', aliases: ['Convolutional Neural Network', 'CNN'] },
  { name: '生成对抗网络', type: 'MODEL', aliases: ['Generative Adversarial Network', 'GAN'] },
  { name: '知识图谱', type: 'CONCEPT', aliases: ['Knowledge Graph'] },
  { name: '知识表示', type: 'CONCEPT', aliases: ['Knowledge Representation'] },
  { name: '本体', type: 'CONCEPT', aliases: ['Ontology'] },
  { name: '产生式系统', type: 'METHOD', aliases: ['Production System', '产生式表示'] },
  { name: '框架表示法', type: 'METHOD', aliases: ['Frame Representation'] },
  { name: '状态空间', type: 'CONCEPT', aliases: ['State Space'] },
  { name: '专家系统', type: 'CONCEPT', aliases: ['Expert System'] },
  { name: '启发式搜索', type: 'ALGORITHM', aliases: ['Heuristic Search'] },
  { name: '盲目搜索', type: 'ALGORITHM', aliases: ['Blind Search'] },
  { name: '博弈搜索', type: 'ALGORITHM', aliases: ['Game Search'] },
  { name: '遗传算法', type: 'ALGORITHM', aliases: ['Genetic Algorithm', 'GA'] },
  { name: '粒子群优化', type: 'ALGORITHM', aliases: ['Particle Swarm Optimization', 'PSO'] },
  { name: '蚁群算法', type: 'ALGORITHM', aliases: ['Ant Colony Algorithm'] },
  { name: '计算机视觉', type: 'TASK', aliases: ['Computer Vision', 'CV'] },
  { name: '自然语言处理', type: 'TASK', aliases: ['Natural Language Processing', 'NLP'] },
  { name: '机器翻译', type: 'APPLICATION', aliases: ['Machine Translation', 'MT'] },
  { name: '语音识别', type: 'TASK', aliases: ['Speech Recognition', 'ASR'] },
  { name: '语音合成', type: 'TASK', aliases: ['Speech Synthesis', 'TTS'] },
  { name: '规划', type: 'CONCEPT', aliases: ['Planning', '经典规划'] },
  { name: '多智能体系统', type: 'CONCEPT', aliases: ['Multi-Agent System', 'MAS'] },
  { name: '智能机器人', type: 'APPLICATION', aliases: ['Intelligent Robot'] },
  { name: '图像处理', type: 'TECHNOLOGY', aliases: ['Image Processing'] },
  { name: '特征提取', type: 'METHOD', aliases: ['Feature Extraction'] },
  { name: '强化学习', type: 'CONCEPT', aliases: ['Reinforcement Learning'] },
  { name: '模式识别', type: 'TASK', aliases: ['Pattern Recognition'] },
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sentenceAround(text, term) {
  const index = text.toLowerCase().indexOf(term.toLowerCase());
  if (index === -1) return '';
  const segments = text.slice(Math.max(0, index - 160), Math.min(text.length, index + term.length + 200));
  const parts = segments.split(/[。！？!?\n]/).map((part) => part.trim()).filter(Boolean);
  const hit = parts.find((part) => part.toLowerCase().includes(term.toLowerCase())) ?? parts[0] ?? '';
  return truncate(hit, 180);
}

function cleanHeading(raw) {
  // 讲义标题行经常把目录项拼在一起：CHAPTER 3 知识表示 1. 知识与知识表示的概念 ...
  return raw.replace(/\s+\d+\s*[.、．]\s.*$/, '').trim();
}

function findChapter(text) {
  const english = text.match(/CHAPTER\s*(\d+)[:：\s]*([^\n]{2,60}?)(?=\s+\d+\s*[.、．]\s|\n|$)/i);
  if (english) return { name: `CHAPTER ${english[1]} ${cleanHeading(english[2])}`, key: english[1] };
  const chinese = text.match(/第([一二三四五六七八九十百]+)章\s*([^\n]{2,50}?)(?=\s+\d+\s*[.、．]\s|\n|$)/);
  if (chinese) return { name: `第${chinese[1]}章 ${cleanHeading(chinese[2])}`, key: chinese[1] };
  return null;
}

function findSections(text) {
  const sections = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.length < 4 || trimmed.length > 70) continue;
    const english = trimmed.match(/^\d+(?:\.\d+)*\.?\s+([A-Za-z][^\n]{2,60})$/);
    const chinese = trimmed.match(/^\d+(?:\.\d+)*[、.]\s*([^\n]{2,50})$/);
    if (english) sections.push(english[1].trim());
    else if (chinese) sections.push(chinese[1].trim());
  }
  return sections.slice(0, 8);
}

/**
 * 离线启发式抽取：不依赖外部模型，用于本地演示、种子图谱与 LLM 未配置时的降级。
 * 召回率低于 LLM，但输出结构一致，可走同一套审核与投影流程。
 */
export function heuristicExtract(text, { maxEntities = 10 } = {}) {
  const entities = new Map();
  const relations = [];

  const chapter = findChapter(text);
  if (chapter) {
    entities.set(chapter.name, {
      name: chapter.name,
      type: 'CHAPTER',
      description: sentenceAround(text, chapter.name) || chapter.name,
      confidence: 0.7,
    });
  }

  for (const section of findSections(text)) {
    if (!entities.has(section)) {
      entities.set(section, {
        name: section,
        type: 'CONCEPT',
        description: sentenceAround(text, section) || section,
        confidence: 0.62,
      });
    }
    if (chapter) {
      relations.push({ source: section, target: chapter.name, type: 'PART_OF', confidence: 0.6 });
    }
  }

  for (const term of GLOSSARY) {
    const names = [term.name, ...term.aliases];
    const matched = names.find((candidate) => {
      if (/^[A-Za-z0-9]+$/.test(candidate)) {
        return new RegExp(`\\b${escapeRegExp(candidate)}\\b`, 'i').test(text);
      }
      return text.includes(candidate);
    });
    if (!matched) continue;
    if (!entities.has(term.name)) {
      entities.set(term.name, {
        name: term.name,
        type: term.type,
        description: sentenceAround(text, matched) || term.name,
        confidence: 0.58,
      });
    }
    if (chapter && entities.size > 1) {
      relations.push({ source: term.name, target: chapter.name, type: 'PART_OF', confidence: 0.55 });
    }
  }

  const list = [...entities.values()].slice(0, maxEntities);
  const allowed = new Set(list.map((entity) => entity.name));
  const uniqueRelations = [];
  const seen = new Set();
  for (const relation of relations) {
    if (!allowed.has(relation.source) || !allowed.has(relation.target)) continue;
    const key = `${relation.source}|${relation.type}|${relation.target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueRelations.push(relation);
  }

  return { entities: list, relations: uniqueRelations.slice(0, 16) };
}

export function createMockProvider() {
  return {
    name: 'mock',
    async extractKnowledge(text) {
      return heuristicExtract(text);
    },
    async answerQuestion(question, { chunks, graphContext }) {
      if (chunks.length === 0) {
        return `课程资料中没有检索到与「${question}」直接相关的内容。可以尝试换用更具体的术语（例如算法名、章节名），或在导入中心补充对应章节后再提问。`;
      }
      const parts = chunks.slice(0, 3).map((chunk, index) => {
        const sentences = chunk.text.replace(/\s+/g, ' ').split(/[。！？!?]/).filter(Boolean).slice(0, 2);
        const excerpt = truncate(sentences.join('。') + '。', 220);
        return `- ${excerpt} [${index + 1}]`;
      });
      const facts = graphContext.slice(0, 3).map(
        (fact) => `- ${fact.source.name} —${fact.type}→ ${fact.target.name}（图谱事实）`,
      );
      return `根据课程资料，与「${question}」相关的内容如下：\n${parts.join('\n')}${
        facts.length > 0 ? `\n\n图谱中的关联：\n${facts.join('\n')}` : ''
      }\n\n以上回答由离线演示模式生成，接入大模型后可获得更完整的讲解。`;
    },
    async health() {
      return { ok: true, provider: 'mock', model: 'heuristic' };
    },
  };
}
