import "dotenv/config";
import fs from "fs";
import path from "path";
import pool from "../db";
import { chunkMarkdown } from "../lib/chunker";
import { embed, toSqlVector } from "../lib/embeddings";

const FOLDER = path.join(process.cwd(), "knowledge");

async function main() {
  const files = fs.readdirSync(FOLDER);
  for (let f = 0; f < files.length; f++) {
    if (files[f].endsWith(".md") === false) {
      continue;
    }
    const markdown = fs.readFileSync(path.join(FOLDER, files[f]), "utf8");
    const chunks = chunkMarkdown(markdown);

    // Replace this file's old chunks (so edits don't leave stale text)
    await pool.query("DELETE FROM help_chunks WHERE source = $1", [files[f]]);
    for (let c = 0; c < chunks.length; c++) {
      const vector = await embed(chunks[c].title + ". " + chunks[c].content);
      await pool.query(
        "INSERT INTO help_chunks (source, title, content, embedding) VALUES ($1, $2, $3, $4::vector)",
        [files[f], chunks[c].title, chunks[c].content, toSqlVector(vector)]
      );
    }
    console.log("✓ " + files[f] + ": " + chunks.length + " chunks");
  }
  await pool.end();
}

main().catch(function (error) {
  console.log(error);
  process.exit(1);
});