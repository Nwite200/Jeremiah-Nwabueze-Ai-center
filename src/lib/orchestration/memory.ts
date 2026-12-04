import { query } from '@/db/pool';

export interface MemoryRecord {
  id: string;
  memoryScope: string;
  memoryKey: string;
  content: string;
  sourceRef: string | null;
  isVerified: boolean;
  createdAt: string;
}

export async function saveMemoryEntry(params: {
  ownerUserId: string;
  agentProfileId?: string | null;
  memoryScope: string;
  memoryKey: string;
  content: string;
  sourceRef?: string | null;
  isVerified?: boolean;
  metadata?: Record<string, unknown>;
}): Promise<MemoryRecord> {
  const res = await query<{
    id: string;
    memory_scope: string;
    memory_key: string;
    content: string;
    source_ref: string | null;
    is_verified: boolean;
    created_at: string;
  }>(
    `INSERT INTO agent_memory (
       owner_user_id, agent_profile_id, memory_scope, memory_key,
       content, source_ref, is_verified, metadata
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
     RETURNING id, memory_scope, memory_key, content, source_ref, is_verified, created_at`,
    [
      params.ownerUserId,
      params.agentProfileId ?? null,
      params.memoryScope.trim(),
      params.memoryKey.trim(),
      params.content.trim(),
      params.sourceRef?.trim() || null,
      params.isVerified ?? false,
      JSON.stringify(params.metadata ?? {}),
    ],
  );

  const r = res.rows[0]!;
  return {
    id: r.id,
    memoryScope: r.memory_scope,
    memoryKey: r.memory_key,
    content: r.content,
    sourceRef: r.source_ref,
    isVerified: r.is_verified,
    createdAt: r.created_at,
  };
}

export async function recallRelevantMemories(params: {
  ownerUserId: string;
  searchText: string;
  scope?: string;
  limit?: number;
}): Promise<MemoryRecord[]> {
  const tokens = params.searchText
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3)
    .slice(0, 6);

  if (tokens.length === 0) {
    return listMemories({ ownerUserId: params.ownerUserId, scope: params.scope, limit: params.limit ?? 5 });
  }

  const likePatterns = tokens.map((t) => `%${t}%`);
  const res = await query<{
    id: string;
    memory_scope: string;
    memory_key: string;
    content: string;
    source_ref: string | null;
    is_verified: boolean;
    created_at: string;
  }>(
    `SELECT id, memory_scope, memory_key, content, source_ref, is_verified, created_at
     FROM agent_memory
     WHERE owner_user_id = $1
       AND ($2::text IS NULL OR memory_scope = $2)
       AND (
         LOWER(memory_key) LIKE ANY($3::text[])
         OR LOWER(content) LIKE ANY($3::text[])
       )
     ORDER BY is_verified DESC, updated_at DESC
     LIMIT $4`,
    [params.ownerUserId, params.scope ?? null, likePatterns, params.limit ?? 6],
  );

  return res.rows.map((r) => ({
    id: r.id,
    memoryScope: r.memory_scope,
    memoryKey: r.memory_key,
    content: r.content,
    sourceRef: r.source_ref,
    isVerified: r.is_verified,
    createdAt: r.created_at,
  }));
}

export async function listMemories(params: {
  ownerUserId: string;
  scope?: string;
  limit?: number;
}): Promise<MemoryRecord[]> {
  const res = await query<{
    id: string;
    memory_scope: string;
    memory_key: string;
    content: string;
    source_ref: string | null;
    is_verified: boolean;
    created_at: string;
  }>(
    `SELECT id, memory_scope, memory_key, content, source_ref, is_verified, created_at
     FROM agent_memory
     WHERE owner_user_id = $1
       AND ($2::text IS NULL OR memory_scope = $2)
     ORDER BY updated_at DESC
     LIMIT $3`,
    [params.ownerUserId, params.scope ?? null, params.limit ?? 30],
  );

  return res.rows.map((r) => ({
    id: r.id,
    memoryScope: r.memory_scope,
    memoryKey: r.memory_key,
    content: r.content,
    sourceRef: r.source_ref,
    isVerified: r.is_verified,
    createdAt: r.created_at,
  }));
}

export async function deleteMemoryEntry(id: string, ownerUserId: string): Promise<boolean> {
  const res = await query(
    'DELETE FROM agent_memory WHERE id = $1 AND owner_user_id = $2',
    [id, ownerUserId],
  );
  return (res.rowCount ?? 0) > 0;
}
