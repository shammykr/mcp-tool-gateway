import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { localhostOriginValidation, toNodeHandler } from "@modelcontextprotocol/node";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { tryRecordAudit } from "./audit.js";
import { authenticate, type Agent } from "./auth.js";
import { config } from "./config.js";
import { db } from "./db.js";
import { toGatewayError } from "./errors.js";
import { mcpHandler, type Caller } from "./mcp.js";
import { loadPolicies } from "./policy.js";

const handleMcp = toNodeHandler(mcpHandler);
// Agents send no Origin header. Browsers do, and the MCP spec requires checking it.
const isOriginValid = localhostOriginValidation();

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = req.url?.split("?")[0];
  if (path === "/healthz") return sendJson(res, 200, { status: "ok" });
  if (path !== "/mcp") return sendJson(res, 404, { error: "Not found" });
  if (!isOriginValid(req, res)) return;

  const traceId = randomUUID();
  res.setHeader("x-trace-id", traceId);

  let agent: Agent;
  try {
    agent = await authenticate(req.headers.authorization);
  } catch (cause) {
    return rejectUnauthenticated(res, cause, traceId);
  }

  const caller: Caller = { agent, traceId };
  const auth: AuthInfo = { token: "", clientId: agent.id, scopes: [], extra: { caller } };
  await handleMcp(Object.assign(req, { auth }), res);
}

async function rejectUnauthenticated(res: ServerResponse, cause: unknown, traceId: string) {
  const error = toGatewayError(cause, traceId);
  const invalidToken = error.code === "UNAUTHENTICATED";
  await tryRecordAudit({
    traceId,
    outcome: invalidToken ? "deny" : "error",
    errorCode: error.code,
    message: error.message,
  });
  if (invalidToken) res.setHeader("www-authenticate", 'Bearer realm="mcp-tool-gateway"');
  sendJson(res, invalidToken ? 401 : 503, { traceId, error: error.toJSON() });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

loadPolicies();

const server = createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    console.error("request failed:", error);
    if (res.headersSent) res.destroy();
    else sendJson(res, 500, { error: "Internal error" });
  });
});
server.listen(config.port, () => console.log(`MCP gateway listening on :${config.port}/mcp`));

process.on("SIGTERM", () => server.close(() => void db.end()));
