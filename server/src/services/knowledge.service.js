import { errors } from '../core/errors.js';
import { buildEntityKey, normalizeEntityName, normalizeEntityType, normalizeRelationType } from '../domain/normalize.js';
import { ENTITY_TYPE_VALUES, RELATION_TYPE_VALUES } from '../domain/ontology.js';

const REVIEW_STATUSES = new Set(['pending', 'approved', 'rejected']);

export function createKnowledgeService({
  entityRepository,
  relationRepository,
  chunkLinkRepository,
  graphRepository,
  auditService,
}) {
  async function listEntities(query) {
    const [result, counts] = await Promise.all([entityRepository.list(query), entityRepository.countByStatus()]);
    return { ...result, counts };
  }

  async function listRelations(query) {
    const [result, counts] = await Promise.all([relationRepository.list(query), relationRepository.countByStatus()]);
    return { ...result, counts };
  }

  async function getEntityDetail(id) {
    const entity = await entityRepository.getById(id);
    if (!entity) throw errors.notFound('实体不存在');
    const [mentions, relations] = await Promise.all([
      chunkLinkRepository.listByEntity(id),
      relationRepository.listForEntity(id, 80),
    ]);
    return { entity, mentions, relations };
  }

  async function createEntity({ name, type, description, courseId }, ctx) {
    const normalizedType = normalizeEntityType(type);
    const normalizedName = normalizeEntityName(name);
    if (normalizedName.length < 2) throw errors.validation('实体名至少 2 个字符');
    const key = buildEntityKey(normalizedName, normalizedType);
    if (await entityRepository.findByKey(key)) throw errors.conflict('同名同类型实体已存在');

    const entity = await entityRepository.createManual({
      key,
      name: normalizedName,
      type: normalizedType,
      description,
      courseId,
      createdBy: ctx.actor?.id,
    });
    await graphRepository.projectEntities([entity]);

    await auditService.record({
      actor: ctx.actor,
      action: 'entity.create',
      resourceType: 'entity',
      resourceId: entity.id,
      requestId: ctx.requestId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { name: entity.name, type: entity.type },
    });
    return entity;
  }

  async function updateEntity(id, patch, ctx) {
    const entity = await entityRepository.getById(id);
    if (!entity) throw errors.notFound('实体不存在');

    const updates = {};
    let nextKey = entity.key;
    if (patch.name !== undefined) updates.name = normalizeEntityName(patch.name);
    if (patch.type !== undefined) {
      const type = String(patch.type).toUpperCase();
      if (!ENTITY_TYPE_VALUES.has(type)) throw errors.validation('实体类型不在本体白名单内');
      updates.type = type;
    }
    if (patch.description !== undefined) updates.description = patch.description;
    if (patch.status !== undefined) {
      if (!REVIEW_STATUSES.has(patch.status)) throw errors.validation('审核状态不合法');
      updates.status = patch.status;
    }

    if (updates.name !== undefined || updates.type !== undefined) {
      nextKey = buildEntityKey(updates.name ?? entity.name, updates.type ?? entity.type);
      const existing = await entityRepository.findByKey(nextKey);
      if (existing && existing.id !== id) throw errors.conflict('修改后与已有实体重复');
      updates.key = nextKey;
    }

    const updated = await entityRepository.update(id, updates);
    await graphRepository.updateEntityStatus(updated);

    await auditService.record({
      actor: ctx.actor,
      action: 'entity.update',
      resourceType: 'entity',
      resourceId: id,
      requestId: ctx.requestId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { changes: Object.keys(updates) },
    });
    return updated;
  }

  async function reviewEntities({ ids, status }, ctx) {
    if (!REVIEW_STATUSES.has(status)) throw errors.validation('审核状态不合法');
    const entities = await entityRepository.bulkUpdateStatus(ids, status);
    if (entities.length === 0) throw errors.notFound('没有可更新的实体');
    await graphRepository.projectEntities(entities);
    await auditService.record({
      actor: ctx.actor,
      action: 'entity.review',
      resourceType: 'entity',
      requestId: ctx.requestId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { ids, status, count: entities.length },
    });
    return { updated: entities.length, status };
  }

  async function createRelation({ sourceEntityId, targetEntityId, type, confidence = 0.9, courseIds = [] }, ctx) {
    if (sourceEntityId === targetEntityId) throw errors.validation('关系两端不能是同一实体');
    const [source, target] = await Promise.all([
      entityRepository.getById(sourceEntityId),
      entityRepository.getById(targetEntityId),
    ]);
    if (!source || !target) throw errors.notFound('关系端点实体不存在');

    const relationType = normalizeRelationType(type);
    if (!RELATION_TYPE_VALUES.has(relationType)) throw errors.validation('关系类型不在本体白名单内');

    const relation = await relationRepository.createManual({
      sourceEntityId,
      targetEntityId,
      type: relationType,
      courseIds,
      confidence,
    });
    await graphRepository.projectRelations([relation]);
    await auditService.record({
      actor: ctx.actor,
      action: 'relation.create',
      resourceType: 'relation',
      resourceId: relation.id,
      requestId: ctx.requestId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { type: relationType, source: source.name, target: target.name },
    });
    return relation;
  }

  async function reviewRelations({ ids, status }, ctx) {
    if (!REVIEW_STATUSES.has(status)) throw errors.validation('审核状态不合法');
    const relations = await relationRepository.bulkUpdateStatus(ids, status);
    if (relations.length === 0) throw errors.notFound('没有可更新的关系');
    for (const relation of relations) await graphRepository.updateRelationStatus(relation);
    await auditService.record({
      actor: ctx.actor,
      action: 'relation.review',
      resourceType: 'relation',
      requestId: ctx.requestId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { ids, status, count: relations.length },
    });
    return { updated: relations.length, status };
  }

  async function deleteEntity(id, ctx) {
    const entity = await entityRepository.getById(id);
    if (!entity) throw errors.notFound('实体不存在');
    await graphRepository.removeEntity(entity);
    await entityRepository.remove(id);
    await auditService.record({
      actor: ctx.actor,
      action: 'entity.delete',
      resourceType: 'entity',
      resourceId: id,
      requestId: ctx.requestId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { name: entity.name, type: entity.type },
    });
  }

  return {
    listEntities,
    listRelations,
    getEntityDetail,
    createEntity,
    updateEntity,
    reviewEntities,
    createRelation,
    reviewRelations,
    deleteEntity,
  };
}
