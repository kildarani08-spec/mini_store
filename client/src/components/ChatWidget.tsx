import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../lib/api";

let API_BASE = "http://localhost:4000";
if (import.meta.env.VITE_API_URL !== undefined) {
  API_BASE = import.meta.env.VITE_API_URL;
}

const WELCOME = "Hi! I can help with your orders, delivery, returns, payments and finding products.";

// "**bold**" → <strong>bold</strong>
function renderText(text: string) {
  const parts = text.split("**");
  const nodes = [];
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      nodes.push(<strong key={i}>{parts[i]}</strong>);
    } else {
      nodes.push(<span key={i}>{parts[i]}</span>);
    }
  }
  return nodes;
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the newest message in view
  useEffect(function () {
    if (listRef.current !== null) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, status]);

  function postChat(history: any[]) {
    return fetch(API_BASE + "/chat", {
      method: "POST",
      credentials: "include",                       // send the login cookie
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: history })
    });
  }

  // Add text to the last (bot) message
  function appendToBot(text: string) {
    setMessages(function (old) {
      const copy = old.slice();
      const last = copy[copy.length - 1];
      copy[copy.length - 1] = { role: "assistant", content: last.content + text };
      return copy;
    });
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const question = input.trim();
    if (question === "" || sending) {
      return;
    }

    // Last 10 messages are enough context
    const history: any[] = [];
    let start = 0;
    if (messages.length > 10) {
      start = messages.length - 10;
    }
    for (let i = start; i < messages.length; i++) {
      if (messages[i].content !== "") {
        history.push(messages[i]);
      }
    }
    history.push({ role: "user", content: question });

    setMessages(history.concat([{ role: "assistant", content: "" }]));
    setInput("");
    setSending(true);
    setStatus("Thinking…");

    try {
      let response = await postChat(history);
      if (response.status === 401) {
        // Login expired → this refreshes the session, then try once more
        await apiRequest("/auth/me").catch(function () { return null; });
        response = await postChat(history);
      }
      if (response.ok === false || response.body === null) {
        let message = "The assistant is unavailable right now.";
        const data = await response.json().catch(function () { return null; });
        if (data !== null && data.message !== undefined) {
          message = data.message;
        }
        appendToBot(message);
        return;
      }

      // Read the stream: "data: {...}\n\n" events
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const part = await reader.read();
        if (part.done) {
          break;
        }
        buffer = buffer + decoder.decode(part.value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = String(events.pop());
        for (let i = 0; i < events.length; i++) {
          if (events[i].startsWith("data: ") === false) {
            continue;
          }
          const data = JSON.parse(events[i].substring(6));
          if (data.type === "status") {
            setStatus(data.text);
          } else if (data.type === "token") {
            setStatus("");
            appendToBot(data.text);
          } else if (data.type === "error") {
            appendToBot(data.message);
          }
        }
      }
    } catch (error) {
      appendToBot("Connection problem. Please try again.");
    } finally {
      setSending(false);
      setStatus("");
    }
  }

  if (open === false) {
    return (
      <button type="button" className="chat-bubble" onClick={function () { setOpen(true); }} aria-label="Open help chat">
        💬
      </button>
    );
  }

  return (
    <div className="chat-panel" role="dialog" aria-label="Help chat">
      <div className="chat-head">
        <span>Mini Store help</span>
        <button type="button" onClick={function () { setOpen(false); }} aria-label="Close chat">✕</button>
      </div>

      <div className="chat-list" ref={listRef}>
        <div className="chat-msg bot">{WELCOME}</div>
        {messages.map(function (message: any, index: number) {
          if (message.content === "") {
            return null;
          }
          let className = "chat-msg bot";
          if (message.role === "user") {
            className = "chat-msg user";
          }
          return <div key={index} className={className}>{renderText(message.content)}</div>;
        })}
        {status !== "" && <div className="chat-status">{status}</div>}
      </div>

      <form className="chat-input" onSubmit={send}>
        <input
          value={input}
          maxLength={500}
          placeholder="Ask about orders, returns…"
          onChange={function (e) { setInput(e.target.value); }}
          disabled={sending}
        />
        <button type="submit" disabled={sending || input.trim() === ""}>Send</button>
      </form>
    </div>
  );
}