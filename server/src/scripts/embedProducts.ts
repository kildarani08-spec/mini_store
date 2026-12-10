import "dotenv/config";
import pool from "../db";
import { refreshChangedEmbeddings } from "../services/embeddingService";

refreshChangedEmbeddings()
  .then(function (count) {
    console.log("Done: " + count + " products updated");
    return pool.end();
  })
  .catch(function (error) {
    console.log(error);
    process.exit(1);
  });