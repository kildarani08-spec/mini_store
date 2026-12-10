import { Router, Request } from "express";
import { z } from "zod";
import jwt from "jsonwebtoken";
import { runChatStream } from "../services/chatService";
import { redisIncrWithTTL } from "../lib/redis";

const router = Router();
const MAX_PER_MINUTE = 20;

const chatSchema = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(1000)
  })).min(1).max(12)
});

// Logged in? → user id from the login token. Guest → null. (Never from the chat text.)
function optionalUserId(req: Request) {
  const header = req.headers.authorization;
  if (header === undefined || header.startsWith("Bearer ") === false) {
    return null;
  }
  try {
    const payload: any = jwt.verify(header.substring(7), String(process.env.JWT_SECRET));
    if (payload.userId !== undefined) {
      return Number(payload.userId);
    }
    if (payload.sub !== undefined) {
      return Number(payload.sub);
    }
    if (payload.id !== undefined) {
      return Number(payload.id);
    }
    return null;
  } catch (error) {
    return null;
  }
}

// POST /chat  → streams Server-Sent Events
router.post("/", async function (req, res) {
  const body = chatSchema.safeParse(req.body);
  if (body.success === false) {
    res.status(400).json({ message: "Message must be 1–1000 characters" });
    return;
  }
  const lastMessage = body.data.messages[body.data.messages.length - 1];
  if (lastMessage.role !== "user" || lastMessage.content.length > 500) {
    res.status(400).json({ message: "Please keep your question under 500 characters" });
    return;
  }

  // Guardrail: max 20 questions per minute per IP
  const count = await redisIncrWithTTL("chat:" + req.ip, 60);
  if (count !== null && count > MAX_PER_MINUTE) {
    res.status(429).json({ message: "Too many questions. Please wait a minute." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  function send(event: any) {
    res.write("data: " + JSON.stringify(event) + "\n\n");
  }

  try {
    await runChatStream(body.data.messages, optionalUserId(req), send);
  } catch (error: any) {
    console.log("Chat error:", error.message);
    send({ type: "error", message: "The assistant is unavailable right now. Please try again." });
  }
  res.end();
});

export default router;