import { setTimeout as sleep } from "node:timers/promises";
import { GatewayError } from "./errors.js";
import type { Tool } from "./registry.js";

const MAX_ATTEMPTS = 3;
const BASE_BACKOFF_MS = 200;

/**
 * Calls a tool's backend, giving each attempt the tool's own timeout. Transient
 * failures are retried only for idempotent tools: after a timeout there is no way
 * to know whether the backend already acted.
 */
export async function executeTool(
  tool: Tool,
  input: unknown,
  traceId: string,
  onAttempt: (attempt: number) => void,
): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    onAttempt(attempt);
    try {
      return await callBackend(tool, input, traceId);
    } catch (error) {
      const retry = error instanceof GatewayError && error.retryable && attempt < MAX_ATTEMPTS;
      if (!retry) throw error;
      // Exponential backoff with jitter, so callers do not retry in lockstep.
      await sleep(BASE_BACKOFF_MS * 2 ** (attempt - 1) * (0.5 + Math.random()));
    }
  }
}

async function callBackend(tool: Tool, input: unknown, traceId: string): Promise<unknown> {
  let response: Response;
  let body: any;
  try {
    // The agent's token is deliberately not forwarded to the backend.
    response = await fetch(tool.backendUrl, {
      method: "POST",
      headers: { "content-type": "application/json", "x-trace-id": traceId },
      body: JSON.stringify(input),
      redirect: "error",
      signal: AbortSignal.timeout(tool.timeoutMs),
    });
    body = await response.json();
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new GatewayError(
        "BACKEND_TIMEOUT",
        `${tool.name} did not respond within ${tool.timeoutMs} ms.${outcomeHint(tool)}`,
        tool.idempotent,
      );
    }
    throw unavailable(tool);
  }

  if (response.ok) return body;
  if (response.status >= 500 || response.status === 429) throw unavailable(tool);
  const reason = typeof body?.error === "string" ? body.error : `status ${response.status}`;
  throw new GatewayError("BACKEND_REJECTED", `${tool.name} rejected the call: ${reason}`);
}

function unavailable(tool: Tool): GatewayError {
  return new GatewayError(
    "BACKEND_UNAVAILABLE",
    `The backend for ${tool.name} is unavailable.${outcomeHint(tool)}`,
    tool.idempotent,
  );
}

function outcomeHint(tool: Tool): string {
  return tool.idempotent ? "" : " The action may have taken effect; check before repeating it.";
}
