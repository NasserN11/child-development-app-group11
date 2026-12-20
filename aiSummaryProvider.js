const { rolePrompts } = require("./aiSummaryPolicy");

function createGeminiAdapter({
  apiKey = process.env.GEMINI_API_KEY,
  model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  fetchImpl = globalThis.fetch,
  timeoutMs = 15_000,
} = {}) {
  return async ({ role, facts }) => {
    if (!apiKey || !/^[a-z0-9][a-z0-9.-]*$/i.test(model)) {
      throw new Error("Summary provider is not configured");
    }
    const response = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: rolePrompts[role] +
            " Choose up to three useful factual highlights by their zero-based indices. " +
            "Return only an object with a highlights array of distinct indices. Never generate prose." }] },
          contents: [{ parts: [{ text: JSON.stringify(facts) }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema: {
              type: "object",
              properties: { highlights: { type: "array", items: { type: "integer" }, maxItems: 3 } },
              required: ["highlights"],
              additionalProperties: false,
            },
          },
        }),
      },
    );
    if (!response.ok) throw new Error("Summary provider failed");
    const data = await response.json();
    const candidate = data.candidates?.[0];
    if (candidate?.finishReason !== "STOP") throw new Error("Summary provider returned no result");
    const json = candidate.content?.parts?.filter(part => !part.thought)
      .map(part => part.text || "").join("");
    return JSON.parse(json);
  };
}

module.exports = { createGeminiAdapter };

function createOpenRouterAdapter({
  apiKey = process.env.OPENROUTER_API_KEY,
  fetchImpl = globalThis.fetch,
} = {}) {
  return async ({ role, facts }) => {
    if (!apiKey?.trim()) throw new Error("Missing OpenRouter key");
    const options = {
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    };
    const base = "https://openrouter.ai/api/v1";
    const key = await fetchImpl(base + "/key", options);
    if (!key.ok) throw new Error("Cannot verify OpenRouter budget");
    const { data } = await key.json();
    if (!Number.isFinite(data.limit) || data.limit <= 0 || data.limit > 1 ||
        data.limit_reset !== null || !Number.isFinite(data.limit_remaining) ||
        data.limit_remaining < 0.001) {
      throw new Error("Use a non-renewing OpenRouter key capped at $1 with available credit");
    }
    const response = await fetchImpl(base + "/chat/completions", {
      ...options,
      method: "POST",
      body: JSON.stringify({
        model: "deepseek/deepseek-v4.1-flash-1214",
        provider: { sort: "price", require_parameters: true, allow_fallbacks: false,
          max_price: { prompt: 0.10, completion: 0.60 } },
        reasoning: { enabled: false },
        max_tokens: 96,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: rolePrompts[role] +
            ' Return only a JSON object like {"highlights":[0]} with one to three distinct zero-based fact indices in priority order. No prose.' },
          { role: "user", content: JSON.stringify(facts) },
        ],
      }),
    });
    if (!response.ok) throw new Error("OpenRouter request failed");
    const choice = (await response.json()).choices?.[0];
    if (choice?.finish_reason !== "stop") throw new Error("Incomplete OpenRouter response");
    return JSON.parse(choice.message.content);
  };
}

module.exports.createOpenRouterAdapter = createOpenRouterAdapter;
