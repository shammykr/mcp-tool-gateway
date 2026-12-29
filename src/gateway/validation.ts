import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { GatewayError } from "./errors.js";
import type { Tool } from "./registry.js";

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats.default(ajv);

// Keyed by schema text, so editing a registry row takes effect immediately.
const validators = new Map<string, ValidateFunction>();

function validatorFor(tool: Tool): ValidateFunction {
  const key = JSON.stringify(tool.inputSchema);
  let validate = validators.get(key);
  if (!validate) {
    validate = ajv.compile(tool.inputSchema);
    validators.set(key, validate);
  }
  return validate;
}

export function validateInput(tool: Tool, input: unknown): void {
  const validate = validatorFor(tool);
  if (validate(input)) return;

  const problems = (validate.errors ?? []).map(({ instancePath, message, params }) => {
    const detail = params.allowedValues ?? params.additionalProperty;
    return `${instancePath || "input"} ${message}${detail ? ` (${[detail].flat().join(", ")})` : ""}`;
  });
  throw new GatewayError("INVALID_INPUT", `Invalid input for ${tool.name}: ${problems.join("; ")}`);
}
