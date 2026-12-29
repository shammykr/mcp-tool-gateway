import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as cedar from "@cedar-policy/cedar-wasm/nodejs";
import type { Agent } from "./auth.js";
import { config } from "./config.js";
import type { Tool } from "./registry.js";

const POLICY_SET = "gateway";

/** Parses and type-checks the policies, so a bad policy file stops startup. */
export function loadPolicies(): void {
  const schema = readFileSync(join(config.policyDir, "schema.cedarschema"), "utf8");
  const policies = { staticPolicies: readFileSync(join(config.policyDir, "gateway.cedar"), "utf8") };

  const validation = cedar.validate({ schema, policies });
  const problems =
    validation.type === "failure"
      ? validation.errors
      : validation.validationErrors.map(({ error }) => error);
  if (problems.length > 0) {
    throw new Error(`Invalid Cedar policies: ${problems.map((p) => p.message).join("; ")}`);
  }

  for (const parsed of [
    cedar.preparseSchema(POLICY_SET, schema),
    cedar.preparsePolicySet(POLICY_SET, policies),
  ]) {
    if (parsed.type === "failure") {
      throw new Error(`Invalid Cedar policies: ${parsed.errors.map((e) => e.message).join("; ")}`);
    }
  }
}

export function isAllowed(agent: Agent, tool: Tool): boolean {
  const principal = { type: "Agent", id: agent.id };
  const resource = { type: "Tool", id: tool.name };

  const answer = cedar.statefulIsAuthorized({
    principal,
    action: { type: "Action", id: "call_tool" },
    resource,
    context: {},
    entities: [
      { uid: principal, attrs: { regions: agent.regions }, parents: [] },
      { uid: resource, attrs: { region: tool.region }, parents: [] },
    ],
    preparsedSchemaName: POLICY_SET,
    preparsedPolicySetId: POLICY_SET,
    validateRequest: true,
  });

  // Cedar skips policies that fail to evaluate. A skipped forbid would open
  // access, so any evaluation error counts as a deny.
  const errors =
    answer.type === "failure" ? answer.errors : answer.response.diagnostics.errors;
  if (errors.length > 0) {
    console.error("policy evaluation failed, denying:", JSON.stringify(errors));
    return false;
  }
  return answer.type === "success" && answer.response.decision === "allow";
}
