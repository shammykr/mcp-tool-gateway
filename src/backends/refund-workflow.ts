import pg from "pg";
import { RejectedError } from "./errors.js";

const db = new pg.Pool({ connectionString: process.env.WRITER_DATABASE_URL });
db.on("error", (error) => console.error("postgres connection error:", error.message));

/** Demo tool 3: a multi-step workflow that either completes fully or changes nothing. */
export async function refundOrder(input: { order_id: number; reason: string }) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");

    // Step 1: load the order, locking it against a concurrent refund.
    const { rows } = await client.query(
      "SELECT status, total_cents FROM orders WHERE id = $1 FOR UPDATE",
      [input.order_id],
    );
    const order = rows[0];

    // Step 2: check that it can be refunded.
    if (!order) throw new RejectedError(`order ${input.order_id} does not exist`);
    if (order.status !== "delivered") {
      throw new RejectedError(`order ${input.order_id} is ${order.status}, not delivered`);
    }

    // Step 3: record the refund.
    const refund = await client.query(
      "INSERT INTO refunds (order_id, amount_cents, reason) VALUES ($1, $2, $3) RETURNING id",
      [input.order_id, order.total_cents, input.reason],
    );

    // Step 4: update the order.
    await client.query("UPDATE orders SET status = 'refunded' WHERE id = $1", [input.order_id]);

    await client.query("COMMIT");
    return {
      refund_id: refund.rows[0].id,
      order_id: input.order_id,
      amount_cents: order.total_cents,
      steps: ["order_loaded", "eligibility_checked", "refund_recorded", "order_updated"],
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
