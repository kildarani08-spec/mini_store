import pool from "../db";
import { embed, toSqlVector } from "../lib/embeddings";

const MIN_SCORE = 0.3;

// Question → the closest policy chunks
export async function searchHelp(question: string, limit: number) {
  const vector = await embed(question);
  const result = await pool.query(
    "SELECT id, source, title, content, ROUND((1 - (embedding <=> $1::vector))::numeric, 2) AS score" +
    " FROM help_chunks ORDER BY embedding <=> $1::vector LIMIT $2",
    [toSqlVector(vector), limit]
  );
  const chunks: any[] = [];
  for (let i = 0; i < result.rows.length; i++) {
    result.rows[i].score = Number(result.rows[i].score);
    if (result.rows[i].score >= MIN_SCORE) {
      chunks.push(result.rows[i]);
    }
  }
  return chunks;
}