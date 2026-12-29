import { createServer, type IncomingMessage } from "node:http";
import { RejectedError } from "./errors.js";
import { queryOrders } from "./orders.js";
import { refundOrder } from "./refund-workflow.js";
import { getShippingQuote } from "./shipping.js";

// Demo backends for the three seeded tools. They stand in for separate internal
// services, and are only reachable from the gateway's network.
const routes: Record<string, (input: any) => unknown> = {
  "/orders/query": queryOrders,
  "/shipping/quote": getShippingQuote,
  "/workflows/refund": refundOrder,
};

async function readJson(req: IncomingMessage): Promise<unknown> {
  let body = "";
  for await (const chunk of req.setEncoding("utf8")) body += chunk;
  return JSON.parse(body);
}

const server = createServer(async (req, res) => {
  const send = (status: number, body: unknown) => {
    console.log(`[${req.headers["x-trace-id"]}] ${req.method} ${req.url} ${status}`);
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  };

  const route = routes[req.url ?? ""];
  if (!route || req.method !== "POST") return send(404, { error: "Not found" });
  try {
    send(200, await route(await readJson(req)));
  } catch (error) {
    if (error instanceof RejectedError) return send(409, { error: error.message });
    console.error(error);
    send(500, { error: "Internal error" });
  }
});
server.listen(4000, () => console.log("demo backends listening on :4000"));

process.on("SIGTERM", () => process.exit(0));
