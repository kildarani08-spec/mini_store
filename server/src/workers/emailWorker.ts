import "dotenv/config";
import { Worker } from "bullmq";
import { getRedisConnectionOptions } from "../lib/queue";
import { sendEmail } from "../lib/mailer";

const connection = getRedisConnectionOptions();

if (connection === null) {
  console.log("REDIS_URL missing - email worker cannot start");
  process.exit(1);
}

const worker = new Worker(
  "email",
  async function (job) {
    console.log("Processing job " + job.id + " (" + job.name + ")");

    if (job.name === "account_locked") {
      await sendEmail(
        job.data.email,
        "Your Mini Store account is temporarily locked",
        "We noticed 5 failed login attempts on your account.\n" +
        "For your security, login is locked for 15 minutes.\n\n" +
        "If this wasn't you, please reset your password."
      );
    } else if (job.name === "order_confirmation") {
      await sendEmail(
        job.data.email,
        "Your Mini Store order " + job.data.orderNumber + " is confirmed",
        "Thank you for your order!\n\n" +
        "Order number: " + job.data.orderNumber + "\n" +
        "We'll let you know when it ships."
      );
          } else if (job.name === "order_status") {
      let message = "";
      if (job.data.status === "SHIPPED") {
        message = "Your order has shipped via " + job.data.carrier + ".\nTracking number: " + job.data.trackingNumber;
      } else if (job.data.status === "DELIVERED") {
        message = "Your order has been delivered. Enjoy!";
      } else if (job.data.status === "CANCELLED") {
        message = "Your order has been cancelled.";
        if (job.data.refunded === true) {
          message = message + "\nYour refund has been started and will reach your account in 5–7 working days.";
        }
      } else if (job.data.status === "REFUNDED") {
        message = "Your refund has been started and will reach your account in 5–7 working days.";
      }
      await sendEmail(
        job.data.email,
        "Update on your Mini Store order " + job.data.orderNumber,
        message + "\n\nOrder number: " + job.data.orderNumber
      );
    } else {
      console.log("Unknown job type: " + job.name);
    }
  },
  { connection: connection }
);

worker.on("completed", function (job) {
  console.log("Job " + job.id + " completed");
});

worker.on("failed", function (job, error) {
  let jobId = "unknown";
  if (job) {
    jobId = String(job.id);
  }
  console.log("Job " + jobId + " failed: " + error.message);
});

console.log("Email worker started");