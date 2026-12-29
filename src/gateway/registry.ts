import { db } from "./db.js";

export interface Tool {
  name: string;
  version: string;
  description: string;
  inputSchema: { type: "object"; [key: string]: unknown };
  region: string;
  backendUrl: string;
  idempotent: boolean;
  timeoutMs: number;
}

const SELECT_LIVE_TOOLS = `
  SELECT name, version, description, region, idempotent,
         input_schema AS "inputSchema", backend_url AS "backendUrl", timeout_ms AS "timeoutMs"
  FROM tools
  WHERE enabled`;

export async function listTools(): Promise<Tool[]> {
  const { rows } = await db.query<Tool>(`${SELECT_LIVE_TOOLS} ORDER BY name`);
  return rows;
}

export async function findTool(name: string): Promise<Tool | undefined> {
  const { rows } = await db.query<Tool>(`${SELECT_LIVE_TOOLS} AND name = $1`, [name]);
  return rows[0];
}
