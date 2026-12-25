const OpenAI = require("openai");
const config = require("../../config/env");
const { AppError } = require("../../shared/errors");
const { createGeminiProvider } = require("./ai.gemini.provider");
const {
  normalizeCitation,
  normalizeCitations,
  responseCitations,
  responseUsedWebSearch,
} = require("./ai.citations");

function unavailable() {
  return new AppError({
    status: 503,
    code: "AI_UNAVAILABLE",
    message: "GymFlow AI is temporarily unavailable. Your message was saved; please try again.",
  });
}

function aborted() {
  return new AppError({
    status: 499,
    code: "AI_ABORTED",
    message: "Generation stopped.",
  });
}

function safeUsage(usage) {
  if (!usage) return null;
  return {
    inputTokens: Number.isSafeInteger(usage.input_tokens) ? usage.input_tokens : null,
    outputTokens: Number.isSafeInteger(usage.output_tokens) ? usage.output_tokens : null,
    totalTokens: Number.isSafeInteger(usage.total_tokens) ? usage.total_tokens : null,
  };
}

function createAiProvider({
  apiKey = config.ai.apiKey,
  model = config.ai.model,
  maxOutputTokens = config.ai.maxOutputTokens,
  createClient = (options) => new OpenAI(options),
  geminiProvider,
} = {}) {
  let client;
  const gemini = geminiProvider || createGeminiProvider();
  const canFallbackToOpenAi = Boolean(apiKey);
  const shouldFallbackFromGemini = (error) => canFallbackToOpenAi &&
    ["AI_UNAVAILABLE", "AI_PROVIDER_REQUEST_INVALID", "AI_PROVIDER_AUTH"].includes(error?.code);
  function responseMessage({ role, content, images, videos }) {
    if (role !== "user") return { role, content };
    if (!Array.isArray(images) || !images.length) {
      return { role, content };
    }
    const text = content || "Analyze the attached image or images.";
    return {
      role,
      content: [
        { type: "input_text", text: text },
        ...images.map(({ dataUrl }) => ({
          type: "input_image",
          image_url: dataUrl,
          detail: "auto",
        })),
      ],
    };
  }

  function responseInput({ messages, instructions, profileVersion, stream = false }) {
    return {
      model,
      instructions,
      input: messages.map((message) => responseMessage({
        role: message.role,
        content: message.content,
        images: message.images,
      })),
      max_output_tokens: maxOutputTokens,
      store: false,
      tools: [{ type: "web_search" }],
      tool_choice: "auto",
      metadata: { application: "gymflow", profile_version: profileVersion },
      ...(stream ? { stream: true } : {}),
    };
  }

  function isAbort(error, signal) {
    return signal?.aborted || error?.name === "AbortError" ||
      error?.name === "APIUserAbortError";
  }

  return {
    async generateReply({ messages, instructions, profileVersion }) {
      if (!apiKey) throw unavailable();
      try {
        client ||= createClient({ apiKey, maxRetries: 1, timeout: 30000 });
        const response = await client.responses.create(responseInput({
          messages, instructions, profileVersion,
        }));
        const content = typeof response.output_text === "string" ? response.output_text.trim() : "";
        if (!content) throw unavailable();
        return {
          content,
          providerResponseId: response.id || null,
          model: response.model || model,
          usage: safeUsage(response.usage),
          citations: responseCitations(response),
          webSearchUsed: responseUsedWebSearch(response),
        };
      } catch (error) {
        if (error?.code === "AI_UNAVAILABLE") throw error;
        throw unavailable();
      }
    },
    async generateGeminiReply({ messages, instructions, profileVersion, model, signal }) {
      try {
        return await gemini.generateReply({ messages, instructions, profileVersion, model, signal });
      } catch (error) {
        if (shouldFallbackFromGemini(error) && typeof this.generateReply === "function") {
          return this.generateReply({ messages, instructions, profileVersion, model, signal });
        }
        throw error;
      }
    },
    async *streamGeminiReply({ messages, instructions, profileVersion, model, signal }) {
      try {
        yield* gemini.streamReply({ messages, instructions, profileVersion, model, signal });
      } catch (error) {
        if (shouldFallbackFromGemini(error) && typeof this.streamReply === "function") {
          yield* this.streamReply({ messages, instructions, profileVersion, model, signal });
          return;
        }
        throw error;
      }
    },
    async createGeminiAgentResponse({ messages, continuation = [], instructions, profileVersion, tools, signal, model }) {
      try {
        return await gemini.createAgentResponse({ messages, continuation, instructions,
          profileVersion, tools, signal, model });
      } catch (error) {
        if (shouldFallbackFromGemini(error) && typeof this.createAgentResponse === "function") {
          return this.createAgentResponse({ messages, continuation, instructions, profileVersion, tools, signal, model });
        }
        throw error;
      }
    },
    async createAgentResponse({ input, messages, continuation = [], instructions, profileVersion, tools, signal }) {
      if (!apiKey) throw unavailable();
      try {
        client ||= createClient({ apiKey, maxRetries: 1, timeout: 30000 });
        const initialInput = Array.isArray(messages)
          ? messages.map((message) => responseMessage({
            role: message.role, content: message.content,
            images: message.images, videos: message.videos,
          }))
          : Array.isArray(input) ? input : [];
        const response = await client.responses.create({
          model,
          instructions,
          input: [...initialInput, ...continuation],
          max_output_tokens: maxOutputTokens,
          store: false,
          tools: [{ type: "web_search" }, ...tools],
          tool_choice: "auto",
          metadata: { application: "gymflow", profile_version: profileVersion },
        }, { signal });
        const output = Array.isArray(response.output) ? response.output : [];
        const calls = output.filter((item) => item?.type === "function_call").map((item) => ({
          callId: item.call_id,
          name: item.name,
          arguments: item.arguments,
        }));
        const content = typeof response.output_text === "string" ? response.output_text.trim() : "";
        if (!content && !calls.length) throw unavailable();
        return {
          content,
          calls,
          output,
          providerResponseId: response.id || null,
          model: response.model || model,
          usage: safeUsage(response.usage),
          citations: responseCitations(response),
          webSearchUsed: responseUsedWebSearch(response),
        };
      } catch (error) {
        if (error?.code === "AI_UNAVAILABLE") throw error;
        throw unavailable();
      }
    },
    async *streamReply({ messages, instructions, profileVersion, signal }) {
      if (!apiKey) throw unavailable();
      try {
        client ||= createClient({ apiKey, maxRetries: 1, timeout: 30000 });
        const stream = await client.responses.create(responseInput({
          messages, instructions, profileVersion, stream: true,
        }), { signal });
        let completed = false;
        let researchStatus = "";
        let citations = [];
        let webSearchUsed = false;
        for await (const event of stream) {
          if (signal?.aborted) throw aborted();
          if (!event || typeof event.type !== "string") throw unavailable();
          if (event.type === "response.output_text.delta") {
            if (typeof event.delta !== "string") throw unavailable();
            if (event.delta) yield { type: "delta", delta: event.delta };
          } else if (["response.web_search_call.in_progress",
            "response.web_search_call.searching"].includes(event.type)) {
            webSearchUsed = true;
            if (researchStatus !== "searching") {
              researchStatus = "searching";
              yield { type: "research", status: "searching" };
            }
          } else if (event.type === "response.web_search_call.completed") {
            webSearchUsed = true;
            if (researchStatus !== "using_sources") {
              researchStatus = "using_sources";
              yield { type: "research", status: "using_sources" };
            }
          } else if (event.type === "response.output_text.annotation.added") {
            const citation = normalizeCitation(event.annotation);
            if (citation && !citations.some(({ url }) => url === citation.url)) {
              citations = normalizeCitations([...citations, citation]);
              yield { type: "citation", citation };
            }
          } else if (event.type === "response.completed") {
            if (!event.response || typeof event.response !== "object") throw unavailable();
            completed = true;
            const finalCitations = normalizeCitations([
              ...citations, ...responseCitations(event.response),
            ]);
            for (const citation of finalCitations) {
              if (!citations.some(({ url }) => url === citation.url)) {
                yield { type: "citation", citation };
              }
            }
            citations = finalCitations;
            yield {
              type: "completed",
              providerResponseId: event.response.id || null,
              model: event.response.model || model,
              usage: safeUsage(event.response.usage),
              citations,
              webSearchUsed: webSearchUsed || responseUsedWebSearch(event.response),
            };
          } else if (["error", "response.failed", "response.incomplete"].includes(event.type)) {
            throw unavailable();
          }
        }
        if (!completed) throw unavailable();
      } catch (error) {
        if (isAbort(error, signal) || error?.code === "AI_ABORTED") throw aborted();
        if (error?.code === "AI_UNAVAILABLE") throw error;
        throw unavailable();
      }
    },
    async generateImage({ prompt, size = "1024x1024", style, quality }) {
      if (!apiKey) throw unavailable();
      try {
        client ||= createClient({ apiKey, maxRetries: 1, timeout: 60000 });
        const params = {
          model: config.ai.imageModel,
          prompt,
          n: 1,
          size,
          response_format: "b64_json",
        };
        if (style) params.style = style;
        if (quality) params.quality = quality;
        const response = await client.images.generate(params);
        const item = response.data?.[0];
        const b64Json = item?.b64_json || "";
        if (!b64Json) throw unavailable();
        return {
          b64Json,
          revisedPrompt: item?.revised_prompt || prompt,
          model: config.ai.imageModel,
          size,
        };
      } catch (error) {
        if (error?.code === "AI_UNAVAILABLE") throw error;
        throw unavailable();
      }
    },
    async editImage({ imageBuffer, mimeType, prompt, size = "1024x1024" }) {
      if (!apiKey) throw unavailable();
      try {
        client ||= createClient({ apiKey, maxRetries: 1, timeout: 60000 });
        const { toFile } = require("openai");
        const fileObj = await toFile(imageBuffer, "reference.png", { type: mimeType || "image/png" });
        const response = await client.images.edit({
          model: config.ai.imageEditModel,
          image: fileObj,
          prompt,
          n: 1,
          size,
          response_format: "b64_json",
        });
        const item = response.data?.[0];
        const b64Json = item?.b64_json || "";
        if (!b64Json) throw unavailable();
        return {
          b64Json,
          revisedPrompt: item?.revised_prompt || prompt,
          model: config.ai.imageEditModel,
          size,
        };
      } catch (error) {
        if (error?.code === "AI_UNAVAILABLE") throw error;
        throw unavailable();
      }
    },
  };
}

module.exports = createAiProvider();
module.exports.createAiProvider = createAiProvider;
module.exports.unavailable = unavailable;
module.exports.aborted = aborted;
