import "dotenv/config";
import pool from "../db";
import { runChat } from "../services/chatService";

async function main() {
  const question = process.argv[2];
  let userId: number | null = null;
  if (process.argv[3] !== undefined) {
    userId = Number(process.argv[3]);        // e.g. 2 = Akira (pretend logged in)
  }
  const result = await runChat([{ role: "user", content: question }], userId);
  console.log("User " + userId + ': "' + question + '"');
  console.log("Tools used: " + result.toolsUsed.join(", "));
  console.log("Bot: " + result.reply);
  await pool.end();
}

main().catch(function (error) {
  console.log(error.message);
  process.exit(1);
});