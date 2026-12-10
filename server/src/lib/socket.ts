import { Server } from "socket.io";
import type { Server as HttpServer } from "http";
import Redis from "ioredis";
import jwt from "jsonwebtoken";
import pool from "../db";
import { ORDER_EVENTS_CHANNEL } from "./events";

const ORDER_NUMBER = /^MS-[A-Z0-9]{8}$/;
const MAX_ORDERS_PER_SOCKET = 5;

// "a=1; auth_token=xyz" → "xyz"
function readCookie(cookieHeader: string | undefined, name: string) {
  if (cookieHeader === undefined) {
    return "";
  }
  const parts = cookieHeader.split(";");
  for (let i = 0; i < parts.length; i++) {
    const pair = parts[i].trim();
    if (pair.startsWith(name + "=")) {
      return decodeURIComponent(pair.substring(name.length + 1));
    }
  }
  return "";
}

// Can this socket watch this order? (same rules as order tracking)
async function canWatch(orderNumber: string, userId: number | null, email: string | null) {
  let result = null;
  if (userId !== null) {
    result = await pool.query(
      "SELECT status FROM orders WHERE order_number = $1 AND user_id = $2",
      [orderNumber, userId]
    );
  } else if (email !== null) {
    result = await pool.query(
      "SELECT status FROM orders WHERE order_number = $1 AND user_id IS NULL AND guest_email = $2",
      [orderNumber, email.toLowerCase()]
    );
  } else {
    return null;
  }
  if (result.rows.length === 0) {
    return null;
  }
  return result.rows[0].status;
}

export function initSocket(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    cors: { origin: process.env.CLIENT_URL, credentials: true }
  });

  // 1. Handshake: login cookie (or auth token) → socket.data.userId
  io.use(function (socket, next) {
    socket.data.userId = null;
    socket.data.watching = 0;

    let token = socket.handshake.auth.token;
    if (typeof token !== "string" || token === "") {
      token = readCookie(socket.handshake.headers.cookie, "auth_token");
    }
    if (typeof token === "string" && token !== "") {
      try {
        const payload: any = jwt.verify(token, process.env.JWT_SECRET as string);
        socket.data.userId = payload.userId;
      } catch (error) {
        // Bad or expired token → continue as guest (guests can still watch with email)
      }
    }
    next();
  });

  // 2. Each connected browser
  io.on("connection", function (socket) {
    socket.on("order:subscribe", async function (data: any, ack: any) {
      if (typeof ack !== "function") {
        return;
      }
      if (data === null || typeof data !== "object" || ORDER_NUMBER.test(String(data.orderNumber)) === false) {
        ack({ ok: false, message: "Invalid order number" });
        return;
      }
      if (socket.data.watching >= MAX_ORDERS_PER_SOCKET) {
        ack({ ok: false, message: "Too many orders" });
        return;
      }

      let email = null;
      if (typeof data.email === "string") {
        email = data.email;
      }

      try {
        const status = await canWatch(data.orderNumber, socket.data.userId, email);
        if (status === null) {
          ack({ ok: false, message: "Order not found" });
          return;
        }
        socket.join("order:" + data.orderNumber);
        socket.data.watching = socket.data.watching + 1;
        ack({ ok: true, status: status });
      } catch (error) {
        ack({ ok: false, message: "Something went wrong" });
      }
    });

    socket.on("order:unsubscribe", function (data: any) {
      if (data !== null && typeof data === "object" && ORDER_NUMBER.test(String(data.orderNumber))) {
        socket.leave("order:" + data.orderNumber);
        socket.data.watching = socket.data.watching - 1;
      }
    });
  });

  // 3. Redis subscriber: order-status announcements → the order's room
  const url = process.env.REDIS_URL;
  if (url !== undefined && url !== "") {
    const subscriber = new Redis(url);
    subscriber.on("error", function (error) {
      console.log("Event subscriber error: " + error.message);
    });
    subscriber.subscribe(ORDER_EVENTS_CHANNEL);
    subscriber.on("message", function (channel, message) {
      try {
        const event = JSON.parse(message);
        io.to("order:" + event.orderNumber).emit("order:status", event);
      } catch (error) {
        console.log("Bad order event: " + message);
      }
    });
    console.log("Live order updates ready");
  }

  return io;
}