import { Queue } from "bullmq";

export function getRedisConnectionOptions() {
  if (!process.env.REDIS_URL) {
    return null;
  }

  const url = new URL(process.env.REDIS_URL);

  let tls = undefined;
  if (url.protocol === "rediss:") {
    tls = {};
  }

  return {
    host: url.hostname,
    port: Number(url.port),
    username: url.username,
    password: decodeURIComponent(url.password),
    tls: tls,
    maxRetriesPerRequest: null
  };
}

// One Queue object per name, created once and reused
const queues: Record<string, Queue> = {};

function getQueue(name: string) {
  if (queues[name] !== undefined) {
    return queues[name];
  }
  const connection = getRedisConnectionOptions();
  if (connection === null) {
    return null;
  }
  const queue = new Queue(name, { connection: connection });
  queues[name] = queue;
  return queue;
}

const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000 },
  removeOnComplete: true,
  removeOnFail: 100
};

export async function addEmailJob(name: string, data: any) {
  const queue = getQueue("email");
  if (queue === null) {
    console.log("Queue not configured - email skipped: " + name);
    return;
  }
  try {
    await queue.add(name, data, DEFAULT_JOB_OPTIONS);
    console.log("Email job queued: " + name);
  } catch (error) {
    console.log("Could not queue email job: " + name);
  }
}

export async function addOrderExpiryJob(orderId: number, delayMinutes: number) {
  const queue = getQueue("orders");
  if (queue === null) {
    console.log("Queue not configured - order expiry not scheduled for order " + orderId);
    return;
  }
  try {
    await queue.add("expire_order", { orderId: orderId }, {
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: true,
      removeOnFail: 100,
      delay: delayMinutes * 60 * 1000,      // run after X minutes
      jobId: "expire-order-" + orderId      // one expiry job per order (no duplicates)
    });
    console.log("Expiry scheduled for order " + orderId + " in " + delayMinutes + " min");
  } catch (error) {
    console.log("Could not schedule expiry for order " + orderId);
  }
}

// A repeating job: runs every X minutes. "upsert" = create it, or update it if it already exists
export async function scheduleReconciliation(everyMinutes: number) {
  const queue = getQueue("orders");
  if (queue === null) {
    console.log("Queue not configured - reconciliation not scheduled");
    return;
  }
  await queue.upsertJobScheduler(
    "reconcile-payments",
    { every: everyMinutes * 60 * 1000 },
    { name: "reconcile_payments", data: {}, opts: { removeOnComplete: true, removeOnFail: 50 } }
  );
  console.log("Reconciliation scheduled every " + everyMinutes + " min");
}