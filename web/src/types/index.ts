export type Role = 'admin' | 'editor' | 'viewer';
export type ReviewStatus = 'pending' | 'approved' | 'rejected';
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'partial' | 'failed';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: 'active' | 'disabled';
  lastLoginAt?: string | null;
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  items: T[];
  pagination: Pagination;
  counts?: Record<string, number>;
}

export interface Course {
  id: string;
  code: string;
  title: string;
  description?: string;
  sourceFilename?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
  chunkCount?: number;
}

export interface Chunk {
  id: string;
  courseId: string;
  documentFilename: string;
  pageNo: number;
  seq: number;
  text: string;
  tokenCount: number;
  extractedAt?: string | null;
  extractionProvider?: string | null;
  createdAt: string;
}

export interface Entity {
  id: string;
  key: string;
  name: string;
  type: string;
  description?: string;
  status: ReviewStatus;
  confidence: number;
  courseIds: string[];
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface Relation {
  id: string;
  sourceEntityId: string;
  targetEntityId: string;
  sourceName: string;
  targetName: string;
  sourceType: string;
  targetType: string;
  type: string;
  status: ReviewStatus;
  confidence: number;
  courseIds: string[];
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface EntityDetail {
  entity: Entity;
  mentions: Array<{
    id?: string;
    chunkId: string;
    courseId?: string;
    courseTitle?: string;
    documentFilename?: string;
    pageNo?: number;
    text?: string;
    weight?: number;
  }>;
  relations: Relation[];
}

export interface DashboardData {
  courses: number;
  chunks: number;
  entities: Record<ReviewStatus, number>;
  relations: Record<ReviewStatus, number>;
  qa: { total: number; last7d: number; avgLatencyMs: number };
  users: number;
  auditTotal: number;
  imports: Record<string, number>;
  recentJobs: ImportJob[];
  distribution: Array<{ id: string; title: string; chunks: number }>;
  trend: Array<{ day: string; count: number }>;
  graph: { concepts: number; courses: number; chunks: number; relations: number } | null;
}

export interface ImportJob {
  id: string;
  type: 'corpus' | 'extraction';
  status: JobStatus;
  courseId?: string | null;
  createdBy?: string | null;
  total: number;
  processed: number;
  failed: number;
  attempts: number;
  payload: Record<string, unknown>;
  error?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GraphNode {
  id: string;
  key: string;
  name: string;
  type: string;
  description?: string;
  status: ReviewStatus;
  confidence: number;
  courseIds: string[];
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: string;
  status: ReviewStatus;
  confidence: number;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface Citation {
  index: number;
  chunkId: string;
  courseId: string;
  courseTitle: string;
  document: string;
  page: number;
  snippet: string;
  score: number;
}

export interface GraphFact {
  id: string;
  type: string;
  source: { id: string; name: string; type: string };
  target: { id: string; name: string; type: string };
}

export interface QaAnswer {
  question: string;
  answer: string;
  citations: Citation[];
  graphContext: GraphFact[];
  matchedEntities: Entity[];
  status: 'ok' | 'no_context' | 'error';
  latencyMs: number;
  provider: string;
}

export interface QaHistoryItem {
  id: string;
  question: string;
  answer?: string;
  status: string;
  latencyMs: number;
  provider: string;
  citations?: Citation[];
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  requestId?: string;
  ip?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface HealthDetail {
  status: 'ok' | 'degraded';
  checks: { database: boolean; neo4j: boolean };
  llm: { ok: boolean; provider: string; model: string };
  queuedJobs: number;
  graph: { concepts: number; courses: number; chunks: number; relations: number } | null;
  uptimeSeconds: number;
  version: string;
  node: string;
}

export interface OntologyType {
  value: string;
  label: string;
  color: string;
}

export interface Ontology {
  entityTypes: OntologyType[];
  relationTypes: OntologyType[];
}
