// End-to-end walkthrough against the running stack: npm run demo
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const GATEWAY_URL = process.env.GATEWAY_URL ?? "http://localhost:8088/mcp";
const TOKEN_URL =
  process.env.TOKEN_URL ?? "http://localhost:8080/realms/mcp/protocol/openid-connect/token";
const CLIENT_ID = process.env.CLIENT_ID ?? "support-agent";
const CLIENT_SECRET = process.env.CLIENT_SECRET ?? "support-agent-secret";

async function getToken(): Promise<string> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
    }),
  });
  if (!response.ok) throw new Error(`Token request failed: ${response.status} ${await response.text()}`);
  const { access_token } = (await response.json()) as { access_token: string };
  return access_token;
}

console.log(`1. Get an access token for ${CLIENT_ID}`);
const token = await getToken();
console.log(`   received a ${token.length}-character JWT`);

const client = new Client({ name: "gateway-demo", version: "1.0.0" });
await client.connect(
  new StreamableHTTPClientTransport(new URL(GATEWAY_URL), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  }),
);

async function call(title: string, name: string, args: Record<string, unknown>) {
  console.log(`\n${title}\n   ${name}(${JSON.stringify(args)})`);
  const result = await client.callTool({ name, arguments: args });
  console.log(JSON.stringify(result.structuredContent, null, 2).replace(/^/gm, "   "));
}

console.log("\n2. List the tools this agent may call");
for (const tool of (await client.listTools()).tools) console.log(`   - ${tool.name}: ${tool.description}`);

await call("3. Allowed call", "query_orders", { status: "delivered", limit: 2 });
await call("4. Denied call (no policy permits it)", "refund_order", { order_id: 1001, reason: "damaged" });
await call("5. Invalid input", "query_orders", { status: "lost", limit: 500 });

await client.close();
