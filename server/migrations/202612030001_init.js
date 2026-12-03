/**
 * 初始库结构。原则：
 * - PostgreSQL 是业务事实源（账号、课程、分块、待审核实体、审计、问答日志）
 * - Neo4j 只是图谱投影，可随时由 PG 重建
 * - 所有时间使用 timestamptz，所有主键使用 UUID
 */
export async function up(knex) {
  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('email', 255).notNullable().unique();
    table.text('password_hash').notNullable();
    table.string('name', 80).notNullable();
    table.enu('role', ['admin', 'editor', 'viewer'], { useNative: false }).notNullable().defaultTo('viewer');
    table.enu('status', ['active', 'disabled'], { useNative: false }).notNullable().defaultTo('active');
    table.timestamp('last_login_at', { useTz: true });
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('refresh_tokens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.uuid('family_id').notNullable();
    table.string('token_hash', 64).notNullable().unique();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('revoked_at', { useTz: true });
    table.uuid('replaced_by');
    table.string('user_agent', 255);
    table.string('ip', 64);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index(['user_id', 'family_id']);
  });

  await knex.schema.createTable('courses', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('code', 64).notNullable().unique();
    table.string('title', 200).notNullable();
    table.text('description');
    table.string('source_filename', 255);
    table.uuid('created_by').references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('chunks', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('course_id').notNullable().references('id').inTable('courses').onDelete('CASCADE');
    table.string('document_filename', 255).notNullable();
    table.integer('page_no').notNullable();
    table.integer('seq').notNullable();
    table.text('text').notNullable();
    table.string('content_hash', 64).notNullable();
    table.integer('token_count').notNullable().defaultTo(0);
    table.timestamp('extracted_at', { useTz: true });
    table.string('extraction_provider', 24);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.unique(['course_id', 'content_hash']);
    table.index(['course_id', 'seq']);
  });

  await knex.schema.createTable('import_jobs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.enu('type', ['corpus', 'extraction'], { useNative: false }).notNullable();
    table.enu('status', ['queued', 'running', 'succeeded', 'partial', 'failed'], { useNative: false })
      .notNullable()
      .defaultTo('queued');
    table.uuid('course_id').references('id').inTable('courses').onDelete('SET NULL');
    table.uuid('created_by').references('id').inTable('users').onDelete('SET NULL');
    table.integer('total').notNullable().defaultTo(0);
    table.integer('processed').notNullable().defaultTo(0);
    table.integer('failed').notNullable().defaultTo(0);
    table.integer('attempts').notNullable().defaultTo(0);
    table.jsonb('payload').notNullable().defaultTo(knex.raw("'{}'::jsonb"));
    table.text('error');
    table.timestamp('locked_at', { useTz: true });
    table.timestamp('started_at', { useTz: true });
    table.timestamp('finished_at', { useTz: true });
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index(['status', 'created_at']);
  });

  await knex.schema.createTable('entities', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('key', 200).notNullable().unique();
    table.string('name', 200).notNullable();
    table.string('type', 40).notNullable();
    table.text('description');
    table.enu('status', ['pending', 'approved', 'rejected'], { useNative: false }).notNullable().defaultTo('pending');
    table.decimal('confidence', 4, 3).notNullable().defaultTo(0);
    table.jsonb('course_ids').notNullable().defaultTo(knex.raw("'[]'::jsonb"));
    table.enu('source', ['manual', 'llm', 'heuristic'], { useNative: false }).notNullable().defaultTo('manual');
    table.uuid('created_by').references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index(['status', 'type']);
    table.index(['name']);
  });

  await knex.schema.createTable('relations', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('source_entity_id').notNullable().references('id').inTable('entities').onDelete('CASCADE');
    table.uuid('target_entity_id').notNullable().references('id').inTable('entities').onDelete('CASCADE');
    table.string('type', 40).notNullable();
    table.enu('status', ['pending', 'approved', 'rejected'], { useNative: false }).notNullable().defaultTo('pending');
    table.decimal('confidence', 4, 3).notNullable().defaultTo(0);
    table.jsonb('course_ids').notNullable().defaultTo(knex.raw("'[]'::jsonb"));
    table.enu('source', ['manual', 'llm', 'heuristic'], { useNative: false }).notNullable().defaultTo('manual');
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.unique(['source_entity_id', 'target_entity_id', 'type']);
    table.index(['status', 'type']);
  });

  await knex.schema.createTable('chunk_entity_links', (table) => {
    table.uuid('chunk_id').notNullable().references('id').inTable('chunks').onDelete('CASCADE');
    table.uuid('entity_id').notNullable().references('id').inTable('entities').onDelete('CASCADE');
    table.decimal('weight', 4, 3).notNullable().defaultTo(0.5);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.primary(['chunk_id', 'entity_id']);
    table.index(['entity_id']);
  });

  await knex.schema.createTable('qa_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').references('id').inTable('users').onDelete('SET NULL');
    table.uuid('course_id').references('id').inTable('courses').onDelete('SET NULL');
    table.text('question').notNullable();
    table.text('answer');
    table.jsonb('citations').notNullable().defaultTo(knex.raw("'[]'::jsonb"));
    table.jsonb('graph_context').notNullable().defaultTo(knex.raw("'[]'::jsonb"));
    table.integer('latency_ms').notNullable().defaultTo(0);
    table.enu('status', ['ok', 'no_context', 'error'], { useNative: false }).notNullable().defaultTo('ok');
    table.string('provider', 24).notNullable().defaultTo('mock');
    table.string('request_id', 64);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index(['created_at']);
    table.index(['user_id', 'created_at']);
  });

  await knex.schema.createTable('audit_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('actor_id').references('id').inTable('users').onDelete('SET NULL');
    table.string('actor_email', 255);
    table.string('action', 64).notNullable();
    table.string('resource_type', 40).notNullable();
    table.string('resource_id', 64);
    table.string('request_id', 64);
    table.string('ip', 64);
    table.string('user_agent', 255);
    table.jsonb('metadata').notNullable().defaultTo(knex.raw("'{}'::jsonb"));
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index(['created_at']);
    table.index(['action', 'created_at']);
    table.index(['actor_id', 'created_at']);
  });
}

export async function down(knex) {
  const tables = [
    'audit_logs',
    'qa_logs',
    'chunk_entity_links',
    'relations',
    'entities',
    'import_jobs',
    'chunks',
    'courses',
    'refresh_tokens',
    'users',
  ];
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}
