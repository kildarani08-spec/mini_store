import Redis from "ioredis";
import pool from "../db";

export const ORDER_EVENTS_CHANNEL = "order-events";

let publisher: Redis | null = null;

function getPublisher() {
  if (publisher !== null) {
    return publisher;
  }
  const url = process.env.REDIS_URL;
  if (url === undefined || url === "") {
    return null;
  }
  publisher = new Redis(url, { maxRetriesPerRequest: 1 });
  publisher.on("error", function (error) {
    console.log("Event publisher error: " + error.message);
  });
  return publisher;
}

// Reads the CURRENT status from the DB and announces it.
// Never throws: a live update must never break a payment or an admin action.
export async function publishOrderStatus(orderNumber: string) {
  try {
    const client = getPublisher();
    if (client === null) {
      return;
    }
    const result = await pool.query(
      "SELECT order_number, status, updated_at FROM orders WHERE order_number = $1",
      [orderNumber]
    );
    if (result.rows.length === 0) {
      return;
    }
    const event = {
      orderNumber: result.rows[0].order_number,
      status: result.rows[0].status,
      updatedAt: result.rows[0].updated_at
    };
    await client.publish(ORDER_EVENTS_CHANNEL, JSON.stringify(event));
  } catch (error: any) {
    console.log("Could not publish order event: " + error.message);
  }
}