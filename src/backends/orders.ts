import pg from "pg";

// This role only has SELECT on the orders table, so the tool cannot write.
const db = new pg.Pool({ connectionString: process.env.READER_DATABASE_URL });
db.on("error", (error) => console.error("postgres connection error:", error.message));

/** Demo tool 1: a read-only, parameterized SQL query. */
export async function queryOrders(input: { status?: string; limit?: number }) {
  const { rows } = await db.query(
    `SELECT id, customer, status, total_cents, created_at
     FROM orders
     WHERE $1::text IS NULL OR status = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [input.status ?? null, input.limit ?? 10],
  );
  return { orders: rows };
}
