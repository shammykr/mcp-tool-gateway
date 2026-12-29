import pg from "pg";
import { config } from "./config.js";

export const db = new pg.Pool({
  connectionString: config.databaseUrl,
  connectionTimeoutMillis: 3000,
  query_timeout: 5000,
});

// Without a listener, an idle connection dropping would crash the process.
db.on("error", (error) => console.error("postgres connection error:", error.message));
