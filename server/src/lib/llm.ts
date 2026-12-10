// One place that talks to the LLM provider (Groq, Gemini, OpenAI… via .env)
export class LlmError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function readConfig() {
  let baseUrl = process.env.LLM_BASE_URL;
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL;
  if (baseUrl === undefined || apiKey === undefined || model === undefined || apiKey === "") {
    throw new LlmError("NOT_CONFIGURED", "LLM is not configured");
  }
  // "…/openai/" and "…/openai" both work
  while (baseUrl.endsWith("/")) {
    baseUrl = baseUrl.substring(0, baseUrl.length - 1);
  }
  let timeoutMs = Number(process.env.LLM_TIMEOUT_MS);
  if (Number.isNaN(timeoutMs) || timeoutMs <= 0) {
    timeoutMs = 15000;
  }
  return { baseUrl: baseUrl, apiKey: apiKey, model: model, timeoutMs: timeoutMs };
}

// Some models wrap JSON in ```json … ``` → remove that before parsing
function cleanJsonText(text: string) {
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    const firstNewLine = cleaned.indexOf("\n");
    cleaned = cleaned.substring(firstNewLine + 1);
    const lastFence = cleaned.lastIndexOf("```");
    if (lastFence !== -1) {
      cleaned = cleaned.substring(0, lastFence);
    }
  }
  return cleaned.trim();
}

// Request body. Thinking models (like gpt-oss) also get a low reasoning effort,
// so they don't spend all the tokens "thinking" before writing.
function buildRequestBody(model: string, systemPrompt: string, userPrompt: string, maxTokens: number) {
  const body: Record<string, any> = {
    model: model,
    temperature: 0.7,                          // a little creative, not random
    max_tokens: maxTokens,                     // caps cost + length
    response_format: { type: "json_object" },  // JSON mode
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ]
  };
  const effort = process.env.LLM_REASONING_EFFORT;     // optional: low | medium | high
  if (effort !== undefined && effort !== "") {
    body.reasoning_effort = effort;
  }
  return body;
}

// Ask for JSON, return the parsed object (or throw LlmError)
export async function callLlmJson(systemPrompt: string, userPrompt: string, maxTokens: number) {
  const config = readConfig();
  const started = Date.now();

  let response: Response;
  try {
    response = await fetch(config.baseUrl + "/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + config.apiKey
      },
      body: JSON.stringify(buildRequestBody(config.model, systemPrompt, userPrompt, maxTokens)),
      signal: AbortSignal.timeout(config.timeoutMs)
    });
  } catch (error: any) {
    if (error.name === "TimeoutError") {
      console.log("LLM timeout after " + config.timeoutMs + "ms");
      throw new LlmError("TIMEOUT", "LLM took too long");
    }
    console.log("LLM network error: " + error.message);
    throw new LlmError("NETWORK", "Could not reach the LLM");
  }

  if (response.status === 429) {
    console.log("LLM rate limited (429)");
    throw new LlmError("RATE_LIMITED", "LLM rate limit reached");
  }
  if (response.ok === false) {
    const errorText = await response.text();
    console.log("LLM error " + response.status + ": " + errorText.substring(0, 300));
    throw new LlmError("PROVIDER_ERROR", "LLM returned an error");
  }

  const data: any = await response.json();

  // Observability: how long + how many tokens (tokens = cost)
  let promptTokens = 0;
  let outputTokens = 0;
  if (data.usage !== undefined && data.usage !== null) {
    promptTokens = data.usage.prompt_tokens;
    outputTokens = data.usage.completion_tokens;
  }
  console.log("LLM call: model=" + config.model + " ms=" + (Date.now() - started) +
    " promptTokens=" + promptTokens + " outputTokens=" + outputTokens);

  let content = "";
  let finishReason = "";
  if (data.choices !== undefined && data.choices.length > 0) {
    finishReason = data.choices[0].finish_reason;
    if (data.choices[0].message !== undefined && data.choices[0].message !== null) {
      content = data.choices[0].message.content;
    }
  }
  if (typeof content !== "string" || content === "") {
    console.log("LLM returned no text. finish_reason=" + finishReason);
    throw new LlmError("BAD_OUTPUT", "LLM returned no text");
  }

  try {
    return JSON.parse(cleanJsonText(content));
  } catch (error) {
    console.log("LLM did not return valid JSON. First 200 chars: " + content.substring(0, 200));
    throw new LlmError("BAD_OUTPUT", "LLM did not return valid JSON");
  }
}