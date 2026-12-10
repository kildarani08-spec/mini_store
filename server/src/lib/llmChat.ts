// Chat call with tools (OpenAI-compatible: Groq works the same way)
export async function chatCompletion(messages: any[], tools: any[]) {
  const baseUrl = process.env.LLM_BASE_URL;
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL;
  if (baseUrl === undefined || apiKey === undefined || model === undefined) {
    throw new Error("LLM not configured");
  }
  let timeoutMs = 15000;
  if (process.env.LLM_TIMEOUT_MS !== undefined) {
    timeoutMs = Number(process.env.LLM_TIMEOUT_MS);
  }

  const body: any = {
    model: model,
    messages: messages,
    tools: tools,
    tool_choice: "auto",
    temperature: 0.2,          // low = fewer made-up answers
    max_tokens: 800
  };
  if (process.env.LLM_REASONING_EFFORT !== undefined && process.env.LLM_REASONING_EFFORT !== "") {
    body.reasoning_effort = process.env.LLM_REASONING_EFFORT;
  }

  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, timeoutMs);
  const started = Date.now();
  try {
    const response = await fetch(baseUrl + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + apiKey },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (response.ok === false) {
      const text = await response.text();
      throw new Error("LLM error " + response.status + ": " + text.substring(0, 300));
    }
    const json: any = await response.json();
    if (json.usage !== undefined) {
      console.log("Chat LLM: ms=" + (Date.now() - started) + " promptTokens=" + json.usage.prompt_tokens + " outputTokens=" + json.usage.completion_tokens);
    }
    return json.choices[0].message;
  } finally {
    clearTimeout(timer);
  }
}
// Same call, but streamed: onToken(text) is called for every small piece of the answer
export async function chatCompletionStream(messages: any[], tools: any[], onToken: (text: string) => void) {
  const baseUrl = process.env.LLM_BASE_URL;
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL;
  if (baseUrl === undefined || apiKey === undefined || model === undefined) {
    throw new Error("LLM not configured");
  }
  const body: any = {
    model: model,
    messages: messages,
    tools: tools,
    tool_choice: "auto",
    temperature: 0.2,
    max_tokens: 800,
    stream: true
  };
  if (process.env.LLM_REASONING_EFFORT !== undefined && process.env.LLM_REASONING_EFFORT !== "") {
    body.reasoning_effort = process.env.LLM_REASONING_EFFORT;
  }

  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, 30000);
  const started = Date.now();
  try {
    const response = await fetch(baseUrl + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + apiKey },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (response.ok === false || response.body === null) {
      const text = await response.text();
      throw new Error("LLM error " + response.status + ": " + text.substring(0, 300));
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let content = "";
    const toolCalls: any[] = [];

    while (true) {
      const part = await reader.read();
      if (part.done) {
        break;
      }
      buffer = buffer + decoder.decode(part.value, { stream: true });
      const lines = buffer.split("\n");
      buffer = String(lines.pop());              // last line may be incomplete → keep for next round

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.startsWith("data:") === false) {
          continue;
        }
        const data = line.substring(5).trim();
        if (data === "[DONE]") {
          continue;
        }
        const json = JSON.parse(data);
        if (json.choices === undefined || json.choices.length === 0) {
          continue;
        }
        const delta = json.choices[0].delta;

        // A piece of the answer text
        if (typeof delta.content === "string" && delta.content !== "") {
          content = content + delta.content;
          onToken(delta.content);
        }

        // Tool calls also arrive in pieces → glue them together by index
        if (delta.tool_calls !== undefined) {
          for (let t = 0; t < delta.tool_calls.length; t++) {
            const piece = delta.tool_calls[t];
            if (toolCalls[piece.index] === undefined) {
              toolCalls[piece.index] = { id: "", type: "function", function: { name: "", arguments: "" } };
            }
            const call = toolCalls[piece.index];
            if (piece.id !== undefined) {
              call.id = piece.id;
            }
            if (piece.function !== undefined) {
              if (piece.function.name !== undefined) {
                call.function.name = call.function.name + piece.function.name;
              }
              if (piece.function.arguments !== undefined) {
                call.function.arguments = call.function.arguments + piece.function.arguments;
              }
            }
          }
        }
      }
    }
    console.log("Chat LLM (stream): ms=" + (Date.now() - started));
    return { content: content, tool_calls: toolCalls };
  } finally {
    clearTimeout(timer);
  }
}