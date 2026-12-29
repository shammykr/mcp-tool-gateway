import { db } from "./db.js";
import type { ErrorCode } from "./errors.js";

export interface AuditEvent {
  traceId: string;
  outcome: "allow" | "deny" | "error";
  agent?: string;
  tool?: string;
  toolVersion?: string;
  region?: string;
  errorCode?: ErrorCode;
  message?: string;
  attempts?: number;
  durationMs?: number;
}

export async function recordAudit(event: AuditEvent): Promise<void> {
  await db.query(
    `INSERT INTO audit_log
       (trace_id, outcome, agent, tool, tool_version, region, error_code, message, attempts, duration_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      event.traceId,
      event.outcome,
      event.agent,
      event.tool,
      event.toolVersion,
      event.region,
      event.errorCode,
      event.message,
      event.attempts,
      event.durationMs,
    ],
  );
}

/** For failures the caller is told about anyway, so a lost row must not mask them. */
export async function tryRecordAudit(event: AuditEvent): Promise<void> {
  try {
    await recordAudit(event);
  } catch (error) {
    console.error(`[${event.traceId}] could not write audit event:`, event, error);
  }
}
