import "dotenv/config";
import { Worker } from "bullmq";
import { getRedisConnectionOptions, scheduleReconciliation } from "../lib/queue";
import { expireOrder } from "../services/orderService";
import { reconcilePayments } from "../services/paymentService";
import { ORDER_SETTINGS } from "../config/orderConfig";

const connection = getRedisConnectionOptions();

if (connection === null) {
  console.log("REDIS_URL missing - order worker cannot start");
  process.exit(1);
}

const worker = new Worker(
  "orders",
  async function (job) {
    if (job.name === "expire_order") {
      const cancelled = await expireOrder(job.data.orderId);
      if (cancelled === true) {
        console.log("Order " + job.data.orderId + " expired → cancelled, stock released");
      } else {
        console.log("Order " + job.data.orderId + " already paid/cancelled → nothing to do");
      }
    } else if (job.name === "reconcile_payments") {
      const result = await reconcilePayments();
      console.log("Reconciliation: checked " + result.checked + ", fixed " + result.fixed);
    }
  },
  { connection: connection }
);

worker.on("failed", function (job, error) {
  let jobId = "unknown";
  if (job) {
    jobId = String(job.id);
  }
  console.log("Order job " + jobId + " failed: " + error.message);
});

scheduleReconciliation(ORDER_SETTINGS.reconcileEveryMinutes);
console.log("Order worker started");