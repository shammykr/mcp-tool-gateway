# MCP Tool Gateway

A gateway between AI agents and backend tools. Agents connect to one [MCP](https://modelcontextprotocol.io) endpoint, discover the tools they are allowed to use, and call them. For every call, the gateway verifies the caller's token, checks a Cedar policy, validates the input, calls the backend, and writes an audit record.

- **One MCP endpoint** (Streamable HTTP) with `tools/list` and `tools/call`, backed by a PostgreSQL tool registry
- **OAuth 2.0 / OIDC** access tokens checked on every request: signature (JWKS), issuer, audience and expiry
- **Cedar policies** scoped by agent, tool and region, denying by default; agents only see tools they may call
- **JSON Schema validation** and typed errors (`code`, `message`, `retryable`)
- **Per-tool timeouts**, and retries with backoff for idempotent tools only
- **Audit log** of every allow, deny and error, with a trace ID that the caller also receives

## Architecture

```
              1. get token   +------------+
           +---------------->|  Keycloak  |
           |                 +------------+
           |                       ^ JWKS
+----------+-+  2. POST /mcp +-----+----------------------------+      +-----------------+
|  AI agent  +-------------->|  Gateway                         |      |  Tool backends  |
| (MCP client)|  Bearer JWT  |  authenticate -> look up tool -> +----->|  SQL query      |
+------------+<--------------+  authorize -> validate -> call   |      |  HTTP service   |
               result/error  +-----+----------------------------+      |  workflow       |
               + trace ID          |                                   +-----------------+
                                   v
                             +------------+
                             | PostgreSQL |  tool registry, audit log
                             +------------+
```

| Path | Purpose |
| --- | --- |
| `src/gateway/index.ts` | HTTP server, authentication gate, trace IDs |
| `src/gateway/mcp.ts` | `tools/list` and `tools/call`: the order of checks for each call |
| `src/gateway/auth.ts` | Token verification |
| `src/gateway/policy.ts` | Cedar authorization |
| `src/gateway/registry.ts` | Tool lookup in PostgreSQL |
| `src/gateway/validation.ts` | JSON Schema input validation |
| `src/gateway/executor.ts` | Backend calls: timeouts, retries, backoff |
| `src/gateway/audit.ts` | Audit log writes |
| `src/backends/` | Demo backends for the three seeded tools |
| `policies/` | Cedar policies and schema |
| `db/`, `keycloak/` | Database schema and seed data, demo identity realm |

## Run it

You need Docker and Node.js 22 or newer. Ports 8080 (Keycloak) and 8088 (gateway) must be free.

```sh
docker compose up -d --build --wait
npm install
npm run demo
```

The demo gets a token, lists tools, makes an allowed call, and then shows a denied call and an invalid one. The step titles are written for `support-agent`. The same steps as `ops-agent` come out the other way round, because that agent may only call `refund_order`:

```sh
CLIENT_ID=ops-agent CLIENT_SECRET=ops-agent-secret npm run demo
```

Read the audit log:

```sh
docker compose exec postgres psql -U postgres gateway \
  -c "SELECT created_at, trace_id, outcome, agent, tool, error_code FROM audit_log ORDER BY id"
```

Remove everything, including data: `docker compose down -v`

All credentials in this repo are demo values for local use.

### Demo agents and tools

| Tool | Region | Idempotent | `support-agent` (us) | `ops-agent` (eu) |
| --- | --- | --- | --- | --- |
| `query_orders`: read-only SQL query | us | yes | allowed | denied: wrong region |
| `get_shipping_quote`: HTTP service call | us | yes | allowed | denied: wrong region |
| `refund_order`: multi-step workflow | eu | no | denied: no policy | allowed |

To add a tool, insert a row into `tools` and permit it in `policies/gateway.cedar`. Registry changes apply immediately; policy changes need a rebuild (`docker compose up -d --build gateway`).

## Errors

Failed calls return an MCP tool result with `isError: true`, so the agent can read the error and react to it:

```json
{
  "traceId": "2353a0f3-5e3e-4a00-a499-51097463d240",
  "error": {
    "code": "INVALID_INPUT",
    "message": "Invalid input for query_orders: /limit must be <= 50",
    "retryable": false
  }
}
```

`retryable` means the same call, unchanged, may succeed later and is safe to repeat.

| Code | Retryable | Meaning |
| --- | --- | --- |
| `UNAUTHENTICATED` (HTTP 401) | no | Token missing, invalid or expired |
| `AUTH_UNAVAILABLE` (HTTP 503) | yes | Signing keys could not be fetched |
| `TOOL_NOT_FOUND` | no | No live tool has this name |
| `ACCESS_DENIED` | no | No policy allows this call |
| `INVALID_INPUT` | no | Input does not match the tool's schema |
| `BACKEND_REJECTED` | no | The backend refused the request (4xx) |
| `BACKEND_TIMEOUT`, `BACKEND_UNAVAILABLE` | idempotent tools only | The backend was slow, unreachable or failing |
| `INTERNAL_ERROR` | no | Unexpected gateway failure, details in its logs |

## Design tradeoffs

- **The audit log fails closed.** The `allow` row is written before the backend is called, so a call that cannot be audited does not run. This adds a database write to each call and makes PostgreSQL a hard dependency. `allow` records the authorization decision; if the call then fails, an `error` row with the same trace ID follows. The gateway's database role can only insert into the log.
- **Rejected tokens are audited too.** This is useful for spotting attacks, but unauthenticated traffic can cause writes, so a public deployment needs rate limiting in front.
- **Inputs are not logged.** They may contain personal data. The cost is less detail when investigating a call.
- **Only idempotent tools are retried.** After a timeout, the gateway cannot know whether a refund went through, so it reports the uncertainty instead of risking a second one. The timeout applies to each attempt, so an idempotent call can take up to three timeouts plus backoff.
- **Policies live in files, tools in the database.** Policies are type-checked at startup and reviewed like code, while tools can change without a restart. A new tool is unreachable for agents with tool-specific permits until a policy names it. `ops-agent` has a blanket permit, so it can use any new tool in its regions.
- **Regions come from the token.** The identity provider decides where an agent may operate, and a Cedar `forbid` rule enforces it over any permit.
- **Backends trust the network.** They are not published outside the Compose network, and the agent's token is never forwarded to them. A real deployment should add service-to-service authentication.
- **`TOOL_NOT_FOUND` and `ACCESS_DENIED` are separate.** This is clearer for agents and operators, but lets an authenticated agent learn that a tool name exists.
- **One live version per tool.** The registry stores several versions, but MCP identifies tools by name, so exactly one can be enabled.
- **Clients are registered in advance.** The gateway does not serve the OAuth discovery metadata that lets MCP clients find the identity provider on their own.
