import "dotenv/config";
import pool from "../db";
import { embed, toSqlVector } from "../lib/embeddings";

async function main() {
  const question = process.argv[2];                 // the text after the command
  const vector = await embed(question);
  const result = await pool.query(
    "SELECT id, name, ROUND((1 - (embedding <=> $1::vector))::numeric, 2) AS score" +
    " FROM products WHERE embedding IS NOT NULL" +
    " ORDER BY embedding <=> $1::vector LIMIT 5",
    [toSqlVector(vector)]
  );
  console.log('Search: "' + question + '"');
  for (let i = 0; i < result.rows.length; i++) {
    console.log("  " + result.rows[i].score + "  " + result.rows[i].name);
  }
  await pool.end();
}

main();