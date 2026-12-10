import pool from "../db";
import { embed, toSqlVector, productText } from "../lib/embeddings";

// Re-embed only products whose text changed (or that have no embedding yet)
export async function refreshChangedEmbeddings() {
  const result = await pool.query(
    "SELECT p.id, p.name, p.description, p.embedding_text, (p.embedding IS NULL) AS missing," +
    " c.name AS category, parent.name AS parent_category," +
    " STRING_AGG(DISTINCT v.color, ', ') AS colors" +
    " FROM products p" +
    " JOIN categories c ON c.id = p.category_id" +
    " LEFT JOIN categories parent ON parent.id = c.parent_id" +
    " LEFT JOIN product_variants v ON v.product_id = p.id" +
    " GROUP BY p.id, c.name, parent.name ORDER BY p.id"
  );

  let updated = 0;
  for (let i = 0; i < result.rows.length; i++) {
    const product = result.rows[i];
    const text = productText(product);
    if (product.missing === false && text === product.embedding_text) {
      continue;                                   // nothing changed → skip
    }
    const vector = await embed(text);
    await pool.query(
      "UPDATE products SET embedding = $1::vector, embedding_text = $2 WHERE id = $3",
      [toSqlVector(vector), text, product.id]
    );
    updated = updated + 1;
    console.log("Embedding updated: " + product.id + " " + product.name);
  }
  return updated;
}

// Run in the background; if a save happens while running, run once more after
let running = false;
let runAgain = false;

export function scheduleEmbeddingRefresh() {
  if (running) {
    runAgain = true;
    return;
  }
  running = true;
  refreshChangedEmbeddings()
    .catch(function (error) {
      console.log("Embedding refresh failed:", error.message);   // search keeps old numbers, nothing breaks
    })
    .finally(function () {
      running = false;
      if (runAgain) {
        runAgain = false;
        scheduleEmbeddingRefresh();
      }
    });
}