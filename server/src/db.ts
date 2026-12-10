import { Pool } from "pg";

// Neon (cloud) needs SSL; local Postgres doesn't → DB_SSL=true only on the live server
let ssl: any = false;
if (process.env.DB_SSL === "true") {
  ssl = true;
}

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: ssl
});

export default pool;