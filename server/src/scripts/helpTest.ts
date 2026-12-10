import "dotenv/config";
import pool from "../db";
import { searchHelp } from "../services/helpSearch";

async function main() {
  const question = process.argv[2];
  const chunks = await searchHelp(question, 3);
  console.log('Question: "' + question + '"');
  if (chunks.length === 0) {
    console.log("  (nothing relevant found)");
  }
  for (let i = 0; i < chunks.length; i++) {
    console.log("  " + chunks[i].score + "  " + chunks[i].title);
  }
  await pool.end();
}

main();