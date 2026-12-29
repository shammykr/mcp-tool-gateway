export type ErrorCode =
  | "UNAUTHENTICATED"
  | "AUTH_UNAVAILABLE"
  | "TOOL_NOT_FOUND"
  | "ACCESS_DENIED"
  | "INVALID_INPUT"
  | "BACKEND_REJECTED"
  | "BACKEND_TIMEOUT"
  | "BACKEND_UNAVAILABLE"
  | "INTERNAL_ERROR";

/**
 * An error that is safe to show to the caller. `retryable` means the same call,
 * unchanged, may succeed later and is safe to repeat.
 */
export class GatewayError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "GatewayError";
  }

  toJSON() {
    return { code: this.code, message: this.message, retryable: this.retryable };
  }
}

/** Hides unexpected failures behind a generic error, logging the cause. */
export function toGatewayError(error: unknown, traceId: string): GatewayError {
  if (error instanceof GatewayError) return error;
  console.error(`[${traceId}] unexpected error:`, error);
  return new GatewayError("INTERNAL_ERROR", "The gateway failed to process the request.");
}
