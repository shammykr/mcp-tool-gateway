import {
  createMcpHandler,
  ProtocolError,
  ProtocolErrorCode,
  Server,
  type CallToolResult,
} from "@modelcontextprotocol/server";
import { recordAudit, tryRecordAudit } from "./audit.js";
import type { Agent } from "./auth.js";
import { GatewayError, toGatewayError } from "./errors.js";
import { executeTool } from "./executor.js";
import { isAllowed } from "./policy.js";
import { findTool, listTools } from "./registry.js";
import { validateInput } from "./validation.js";

export interface Caller {
  agent: Agent;
  traceId: string;
}

/** Stateless: every HTTP request gets its own server, bound to its verified caller. */
export const mcpHandler = createMcpHandler(({ authInfo }) => {
  const caller = authInfo?.extra?.caller as Caller | undefined;
  if (!caller) throw new Error("MCP request reached the handler without authentication");

  const server = new Server(
    { name: "mcp-tool-gateway", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler("tools/list", async () => ({ tools: await listAllowedTools(caller) }));
  server.setRequestHandler("tools/call", ({ params }) =>
    callTool(caller, params.name, params.arguments ?? {}),
  );
  return server;
});

async function listAllowedTools({ agent, traceId }: Caller) {
  try {
    const tools = await listTools();
    return tools
      .filter((tool) => isAllowed(agent, tool))
      .map(({ name, version, description, inputSchema, region, idempotent }) => ({
        name,
        description,
        inputSchema,
        annotations: { idempotentHint: idempotent },
        _meta: { version, region },
      }));
  } catch (error) {
    const { message } = toGatewayError(error, traceId);
    throw new ProtocolError(ProtocolErrorCode.InternalError, `${message} (trace ${traceId})`);
  }
}

async function callTool({ agent, traceId }: Caller, name: string, input: unknown): Promise<CallToolResult> {
  const startedAt = performance.now();
  const audit = { traceId, agent: agent.id, tool: name };
  let toolInfo: { toolVersion?: string; region?: string } = {};
  let attempts = 0;

  try {
    const tool = await findTool(name);
    if (!tool) throw new GatewayError("TOOL_NOT_FOUND", `There is no tool named "${name}".`);
    toolInfo = { toolVersion: tool.version, region: tool.region };

    // Authorization comes before validation so a denied caller learns nothing
    // about the tool's schema.
    if (!isAllowed(agent, tool)) {
      throw new GatewayError("ACCESS_DENIED", `Agent "${agent.id}" is not allowed to call ${name}.`);
    }
    // Written before the backend is called: if it cannot be audited, it does not run.
    await recordAudit({ ...audit, ...toolInfo, outcome: "allow" });

    validateInput(tool, input);
    const result = await executeTool(tool, input, traceId, (attempt) => (attempts = attempt));
    return toResult({ traceId, result });
  } catch (cause) {
    const error = toGatewayError(cause, traceId);
    await tryRecordAudit({
      ...audit,
      ...toolInfo,
      outcome: error.code === "ACCESS_DENIED" ? "deny" : "error",
      errorCode: error.code,
      message: error.message,
      attempts,
      durationMs: Math.round(performance.now() - startedAt),
    });
    return { ...toResult({ traceId, error: error.toJSON() }), isError: true };
  }
}

/** Sends the payload both as structured data and as text, for clients that only read text. */
function toResult(payload: Record<string, unknown>): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(payload) }], structuredContent: payload };
}
