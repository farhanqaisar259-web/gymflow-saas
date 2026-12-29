const config = require("../../config/env");
const { AppError } = require("../../shared/errors");

const GROQ_MODELS = Object.freeze([
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-20b",
]);

function isSupportedModel(model) {
  return !model || GROQ_MODELS.includes(model);
}

function mapError(status) {
  if (status === 401 || status === 403) {
    return new AppError({ status: 503, code: "AI_PROVIDER_AUTH", message: "Groq API key was rejected." });
  }
  if (status === 429) {
    return new AppError({ status: 429, code: "AI_PROVIDER_BUSY", message: "Groq free limit reached." });
  }
  return new AppError({ status: 503, code: "AI_UNAVAILABLE", message: "Groq service is temporarily unavailable." });
}

function buildMessages(messages, instructions) {
  const mapped = [];
  if (instructions) {
    mapped.push({ role: "system", content: instructions });
  }
  for (const m of messages || []) {
    mapped.push({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content || ""),
    });
  }
  return mapped;
}

function createGroqProvider({ apiKey = config.ai.groqApiKey, defaultModel = config.ai.groqModel } = {}) {
  return {
    isSupportedModel,
    async generateReply({ messages, instructions, model }) {
      const key = apiKey || config.ai.groqApiKey;
      if (!key) throw new AppError({ status: 503, code: "AI_UNAVAILABLE", message: "Groq is not configured." });
      const selectedModel = model || defaultModel || GROQ_MODELS[0];
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: selectedModel,
          messages: buildMessages(messages, instructions),
          temperature: 0.7,
          max_tokens: 1024,
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw mapError(res.status);
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content?.trim();
      if (!content) throw mapError(503);
      return {
        content,
        providerResponseId: data.id || null,
        model: data.model || selectedModel,
        usage: {
          inputTokens: data.usage?.prompt_tokens ?? null,
          outputTokens: data.usage?.completion_tokens ?? null,
          totalTokens: data.usage?.total_tokens ?? null,
        },
        citations: [],
        webSearchUsed: false,
      };
    },
    async *streamReply({ messages, instructions, model, signal }) {
      const key = apiKey || config.ai.groqApiKey;
      if (!key) throw new AppError({ status: 503, code: "AI_UNAVAILABLE", message: "Groq is not configured." });
      const selectedModel = model || defaultModel || GROQ_MODELS[0];
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: selectedModel,
          messages: buildMessages(messages, instructions),
          temperature: 0.7,
          max_tokens: 1024,
          stream: true,
        }),
        signal,
      });
      if (!res.ok || !res.body) throw mapError(res.status);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let responseId = null;
      let resolvedModel = selectedModel;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") continue;
          try {
            const json = JSON.parse(payload);
            if (json.id) responseId = json.id;
            if (json.model) resolvedModel = json.model;
            const delta = json.choices?.[0]?.delta?.content;
            if (delta) yield { type: "delta", delta };
          } catch {
            // ignore partial SSE chunk
          }
        }
      }

      yield {
        type: "completed",
        providerResponseId: responseId,
        model: resolvedModel,
        usage: { inputTokens: null, outputTokens: null, totalTokens: null },
        citations: [],
        webSearchUsed: false,
      };
    },
    async createAgentResponse(args) {
      return this.generateReply(args);
    },
  };
}

module.exports = { createGroqProvider, GROQ_MODELS };
