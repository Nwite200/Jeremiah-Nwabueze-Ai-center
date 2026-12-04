import { query } from '@/db/pool';

export async function recordAuditLog(params: {
  actorUserId?: string | null;
  actorType?: 'user' | 'agent' | 'worker' | 'system' | 'webhook';
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome: 'allowed' | 'denied' | 'failed' | 'pending_approval';
  ipAddress?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  await query(
    `INSERT INTO audit_logs (
       actor_user_id, actor_type, action, resource_type, resource_id, outcome, ip_address, details
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      params.actorUserId ?? null,
      params.actorType ?? 'user',
      params.action,
      params.resourceType,
      params.resourceId ?? null,
      params.outcome,
      params.ipAddress ?? null,
      JSON.stringify(params.details ?? {}),
    ],
  );
}

export async function recordSecurityEvent(params: {
  userId?: string | null;
  eventType: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  sourceIp?: string | null;
  summary: string;
  payload?: Record<string, unknown>;
}): Promise<void> {
  await query(
    `INSERT INTO security_events (
       user_id, event_type, severity, source_ip, summary, payload
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      params.userId ?? null,
      params.eventType,
      params.severity,
      params.sourceIp ?? null,
      params.summary,
      JSON.stringify(params.payload ?? {}),
    ],
  );
}
