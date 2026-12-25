const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const { createApp } = require("../src/app");
const { hashPassword } = require("../src/modules/auth/password");
const provider = require("../src/modules/ai/ai.provider");
const voiceProvider = require("../src/modules/ai/ai.voice.provider");

const enabled = require("./helpers/test-database").databaseTestsEnabled();
const password = "Personal AI integration 123!";
const visionImage = {
  name: "form.png",
  dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZlZsAAAAASUVORK5CYII=",
};
after(async () => pool.end());

function cookies(response) {
  const values = response.headers.getSetCookie?.() || [response.headers.get("set-cookie")].filter(Boolean);
  const jar = values.map((value) => value.split(";", 1)[0]).join("; ");
  const csrf = /(?:^|; )gym_csrf=([^;]+)/.exec(jar)?.[1];
  return { jar, csrf: csrf && decodeURIComponent(csrf) };
}

function streamEvents(text) {
  return text.trim().split(/\r?\n\r?\n/).map((block) => {
    const lines = block.split(/\r?\n/);
    return {
      event: lines.find((line) => line.startsWith("event: "))?.slice(7),
      data: JSON.parse(lines.find((line) => line.startsWith("data: "))?.slice(6) || "null"),
    };
  });
}

test("Personal AI API enforces auth, CSRF, ownership, tenants, idempotency, and safe failures",
  { skip: !enabled }, async () => {
    const suffix = randomUUID().slice(0, 8);
    const organizations = [randomUUID(), randomUUID()];
    const users = [randomUUID(), randomUUID(), randomUUID()];
    const memberships = users.map(() => randomUUID());
    const originalGenerateReply = provider.generateReply;
    const originalStreamReply = provider.streamReply;
    const originalCreateVoiceSession = voiceProvider.createSession;
    const originalCreateAgentResponse = provider.createAgentResponse;
    const originalCreateGeminiAgentResponse = provider.createGeminiAgentResponse;
    const originalGenerateGeminiReply = provider.generateGeminiReply;
    const originalStreamGeminiReply = provider.streamGeminiReply;
    let providerCalls = 0;
    provider.generateReply = async ({ messages, instructions, profileVersion }) => {
      providerCalls += 1;
      assert.equal(messages.at(-1).role, "user");
      assert.match(instructions, /GymFlow AI/);
      assert.match(profileVersion, /^gymflow-ai-v\d+$/);
      return { content: "Mocked assistant response", providerResponseId: `resp_${providerCalls}`,
        model: "mock-model", usage: { totalTokens: 12 } };
    };
    provider.createAgentResponse = async ({ continuation }) => {
      providerCalls += 1;
      if (Array.isArray(continuation) && continuation.length > 0) {
        return {
          content: "I cannot access the requested GymFlow data with your current permissions.",
          calls: [],
        };
      }
      return {
        content: "Member summary requested",
        calls: [{
          callId: `call_${providerCalls}`,
          name: "get_member_summary",
          arguments: {},
        }],
      };
    };
    provider.createGeminiAgentResponse = (...args) => provider.createAgentResponse(...args);
    provider.generateGeminiReply = (...args) => provider.generateReply(...args);
    provider.streamGeminiReply = (...args) => provider.streamReply(...args);
    let voiceProviderCalls = 0;
    voiceProvider.createSession = async ({ sdp, instructions, organizationId, userId }) => {
      voiceProviderCalls += 1;
      assert.match(sdp, /^v=0/);
      assert.match(instructions, /Live voice rules/);
      assert.equal(organizationId, organizations[0]);
      assert.equal(userId, users[0]);
      return { sdp: "v=0\r\ns=mock-answer\r\n", model: "mock-realtime", voice: "marin" };
    };
    const server = createApp().listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    const request = (path, options = {}) => fetch(`${base}${path}`, options);

    try {
      await pool.query("INSERT INTO organizations (id,name,slug) VALUES (?,?,?),(?,?,?)", [
        organizations[0], "AI Org A", `ai-a-${suffix}`,
        organizations[1], "AI Org B", `ai-b-${suffix}`,
      ]);
      for (let index = 0; index < users.length; index += 1) {
        await pool.query("INSERT INTO users (id,email,display_name) VALUES (?,?,?)", [
          users[index], `ai-${suffix}-${index}@example.com`, `AI User ${index + 1}`,
        ]);
        await pool.query("INSERT INTO user_credentials (user_id,password_hash) VALUES (?,?)", [
          users[index], await hashPassword(password),
        ]);
        await pool.query(`INSERT INTO organization_memberships
          (id,organization_id,user_id) VALUES (?,?,?)`, [
          memberships[index], index === 2 ? organizations[1] : organizations[0], users[index],
        ]);
      }

      const sessions = [];
      for (let index = 0; index < users.length; index += 1) {
        const login = await request("/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: `ai-${suffix}-${index}@example.com`, password }),
        });
        assert.equal(login.status, 200);
        sessions.push(cookies(login));
      }
      const headersFor = (index) => ({
        "Content-Type": "application/json",
        Cookie: sessions[index].jar,
        "X-CSRF-Token": sessions[index].csrf,
        "X-Organization-Id": index === 2 ? organizations[1] : organizations[0],
      });

      assert.equal((await request("/ai/conversations")).status, 401);
      assert.equal((await request("/ai/conversations", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
      })).status, 401);
      const noCsrf = { ...headersFor(0) };
      delete noCsrf["X-CSRF-Token"];
      assert.equal((await request("/ai/conversations", {
        method: "POST", headers: noCsrf, body: "{}",
      })).status, 403);

      const createdResponse = await request("/ai/conversations", {
        method: "POST", headers: headersFor(0), body: JSON.stringify({ mode: "chat" }),
      });
      assert.equal(createdResponse.status, 201);
      const conversation = (await createdResponse.json()).data;
      assert.equal(conversation.title, "New conversation");
      assert.equal(conversation.mode, "chat");

      const listed = await request("/ai/conversations", { headers: headersFor(0) });
      const listedPayload = await listed.json();
      assert.equal(listed.status, 200);
      assert.equal(listedPayload.meta.total, 1);
      assert.equal(listedPayload.data[0].id, conversation.id);
      assert.equal((await request(`/ai/conversations/${conversation.id}`, {
        headers: headersFor(1),
      })).status, 404);
      assert.equal((await request(`/ai/conversations/${conversation.id}`, {
        headers: { ...headersFor(0), "X-Organization-Id": organizations[1] },
      })).status, 403);
      assert.equal((await request("/ai/conversations/not-a-uuid", {
        headers: headersFor(0),
      })).status, 422);

      const renamed = await request(`/ai/conversations/${conversation.id}`, {
        method: "PATCH", headers: headersFor(0), body: JSON.stringify({ title: "Training plan" }),
      });
      assert.equal(renamed.status, 200);
      assert.equal((await renamed.json()).data.title, "Training plan");

      const requestId = randomUUID();
      const sendBody = { requestId, content: "Make me a beginner workout." };
      const sent = await request(`/ai/conversations/${conversation.id}/messages`, {
        method: "POST", headers: headersFor(0), body: JSON.stringify(sendBody),
      });
      assert.equal(sent.status, 201);
      const exchange = (await sent.json()).data;
      assert.equal(exchange.userMessage.content, sendBody.content);
      assert.equal(exchange.assistantMessage.content, "Mocked assistant response");
      assert.equal(exchange.duplicate, false);

      const duplicate = await request(`/ai/conversations/${conversation.id}/messages`, {
        method: "POST", headers: headersFor(0), body: JSON.stringify(sendBody),
      });
      assert.equal(duplicate.status, 200);
      assert.equal((await duplicate.json()).data.duplicate, true);
      assert.equal(providerCalls, 1);
      const duplicateCount = await pool.query(`SELECT role, COUNT(*) AS total FROM ai_messages
        WHERE organization_id=? AND conversation_id=? GROUP BY role`,
      [organizations[0], conversation.id]);
      assert.deepEqual(Object.fromEntries(duplicateCount.rows.map((row) =>
        [row.role, Number(row.total)])), { assistant: 1, user: 1 });

      const agentDenied = await request(`/ai/conversations/${conversation.id}/messages`, {
        method: "POST", headers: headersFor(0), body: JSON.stringify({
          requestId: randomUUID(), content: "Give me a member summary", agentMode: true,
        }),
      });
      assert.equal(agentDenied.status, 201);
      const deniedExchange = (await agentDenied.json()).data;
      assert.equal(deniedExchange.assistantMessage.metadata.gymFlowDataStatus, "permission_denied");
      assert.match(deniedExchange.assistantMessage.content, /current permissions/i);
      assert.equal(providerCalls, 2);

      assert.equal((await request(`/ai/conversations/${conversation.id}/messages`, {
        method: "POST", headers: noCsrf,
        body: JSON.stringify({ requestId: randomUUID(), content: "No CSRF" }),
      })).status, 403);
      assert.equal((await request(`/ai/conversations/${conversation.id}/messages/stream`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: randomUUID(), images: [visionImage] }),
      })).status, 401);
      assert.equal((await request(`/ai/conversations/${conversation.id}/messages/stream`, {
        method: "POST", headers: noCsrf,
        body: JSON.stringify({ requestId: randomUUID(), images: [visionImage] }),
      })).status, 403);
      assert.equal((await request(`/ai/conversations/${conversation.id}/messages/stream`, {
        method: "POST", headers: headersFor(1),
        body: JSON.stringify({ requestId: randomUUID(), images: [visionImage] }),
      })).status, 404);
      assert.equal((await request(`/ai/conversations/${conversation.id}/messages/stream`, {
        method: "POST", headers: { ...headersFor(0), "X-Organization-Id": organizations[1] },
        body: JSON.stringify({ requestId: randomUUID(), images: [visionImage] }),
      })).status, 403);
      assert.equal((await request(`/ai/conversations/${conversation.id}/messages`, {
        method: "POST", headers: headersFor(0), body: JSON.stringify({
          requestId: randomUUID(), content: "x".repeat(8001),
        }),
      })).status, 422);

      const failedRequestId = randomUUID();
      provider.generateReply = async () => { throw new Error("raw provider credential detail"); };
      const failed = await request(`/ai/conversations/${conversation.id}/messages`, {
        method: "POST", headers: headersFor(0),
        body: JSON.stringify({ requestId: failedRequestId, content: "Please retry this",
          provider: "openai" }),
      });
      assert.equal(failed.status, 503);
      const failedPayload = await failed.json();
      assert.equal(failedPayload.error.code, "AI_UNAVAILABLE");
      assert.doesNotMatch(JSON.stringify(failedPayload), /credential|raw provider/i);
      let retryCalls = 0;
      provider.generateReply = async () => {
        retryCalls += 1;
        return { content: "Recovered response", providerResponseId: "resp_recovered",
          model: "mock-model", usage: null };
      };
      const retried = await request(`/ai/conversations/${conversation.id}/messages`, {
        method: "POST", headers: headersFor(0),
        body: JSON.stringify({ requestId: failedRequestId, content: "Please retry this",
          provider: "openai" }),
      });
      assert.equal(retried.status, 201);
      assert.equal((await retried.json()).data.assistantMessage.content, "Recovered response");
      assert.equal(retryCalls, 1);
      const retriedCount = await pool.query(`SELECT role, COUNT(*) AS total FROM ai_messages
        WHERE organization_id=? AND conversation_id=? AND
          (client_request_id=? OR reply_to_message_id=(SELECT id FROM ai_messages
            WHERE organization_id=? AND user_id=? AND client_request_id=?)) GROUP BY role`, [
        organizations[0], conversation.id, failedRequestId,
        organizations[0], users[0], failedRequestId,
      ]);
      assert.deepEqual(Object.fromEntries(retriedCount.rows.map((row) =>
        [row.role, Number(row.total)])), { assistant: 1, user: 1 });

      let streamCalls = 0;
      provider.streamReply = async function* streamReply({ signal }) {
        streamCalls += 1;
        assert.equal(signal.aborted, false);
        yield { type: "delta", delta: "Streamed" };
        yield { type: "delta", delta: " response" };
        yield { type: "completed", providerResponseId: "resp_stream",
          model: "mock-stream", usage: { totalTokens: 8 } };
      };
      const streamRequestId = randomUUID();
      const streamed = await request(`/ai/conversations/${conversation.id}/messages/stream`, {
        method: "POST", headers: headersFor(0), body: JSON.stringify({
          requestId: streamRequestId, content: "Stream this",
        }),
      });
      assert.equal(streamed.status, 200);
      assert.match(streamed.headers.get("content-type"), /text\/event-stream/);
      const events = streamEvents(await streamed.text());
      assert.deepEqual(events.map(({ event }) => event), [
        "message.started", "message.delta", "message.delta", "message.completed",
      ]);
      assert.equal(events.filter(({ event }) => event === "message.delta")
        .map(({ data }) => data.delta).join(""), "Streamed response");
      assert.equal(events.at(-1).data.assistantMessage.content, "Streamed response");
      const streamRows = await pool.query(`SELECT role, content FROM ai_messages
        WHERE organization_id=? AND conversation_id=? AND
          (client_request_id=? OR reply_to_message_id=(SELECT id FROM ai_messages
            WHERE organization_id=? AND user_id=? AND client_request_id=?))
        ORDER BY created_at`, [organizations[0], conversation.id, streamRequestId,
        organizations[0], users[0], streamRequestId]);
      assert.deepEqual(streamRows.rows.map(({ role }) => role), ["user", "assistant"]);
      assert.equal(streamRows.rows[1].content, "Streamed response");

      const streamRetry = await request(`/ai/conversations/${conversation.id}/messages/stream`, {
        method: "POST", headers: headersFor(0), body: JSON.stringify({
          requestId: streamRequestId, content: "Stream this",
        }),
      });
      const retryEvents = streamEvents(await streamRetry.text());
      assert.deepEqual(retryEvents.map(({ event }) => event), [
        "message.started", "message.completed",
      ]);
      assert.equal(retryEvents.at(-1).data.duplicate, true);
      assert.equal(streamCalls, 1);

      provider.streamReply = async function* researchedStream({ signal }) {
        streamCalls += 1;
        assert.equal(signal.aborted, false);
        const citation = { url: "https://example.gov/research", title: "Official research",
          startIndex: 18, endIndex: 21 };
        yield { type: "research", status: "searching" };
        yield { type: "delta", delta: "Researched answer [1]" };
        yield { type: "citation", citation };
        yield { type: "research", status: "using_sources" };
        yield { type: "completed", providerResponseId: "resp_research",
          model: "mock-stream", usage: { totalTokens: 9 }, webSearchUsed: true,
          citations: [citation] };
      };
      const researchRequestId = randomUUID();
      const researched = await request(`/ai/conversations/${conversation.id}/messages/stream`, {
        method: "POST", headers: headersFor(0), body: JSON.stringify({
          requestId: researchRequestId, content: "Research the latest official update",
        }),
      });
      assert.equal(researched.status, 200);
      const researchEvents = streamEvents(await researched.text());
      assert.deepEqual(researchEvents.map(({ event }) => event), [
        "message.started", "research.status", "message.delta", "message.citation",
        "research.status", "message.completed",
      ]);
      assert.deepEqual(researchEvents.filter(({ event }) => event === "research.status")
        .map(({ data }) => data.status), ["searching", "using_sources"]);
      assert.deepEqual(researchEvents.find(({ event }) => event === "message.citation").data, {
        url: "https://example.gov/research", title: "Official research",
        startIndex: 18, endIndex: 21,
      });
      const researchAssistant = researchEvents.at(-1).data.assistantMessage;
      assert.equal(researchAssistant.metadata.webSearchUsed, true);
      assert.equal(researchAssistant.metadata.citations.length, 1);
      assert.doesNotMatch(JSON.stringify(researchEvents), /tool[_ -]?call|reasoning/i);
      const reopenedResearch = await request(`/ai/conversations/${conversation.id}`, {
        headers: headersFor(0),
      });
      const reopenedMessages = (await reopenedResearch.json()).data.messages;
      const persistedResearch = reopenedMessages.find(({ replyToMessageId }) =>
        replyToMessageId === researchEvents[0].data.userMessage.id);
      assert.equal(persistedResearch.metadata.webSearchUsed, true);
      assert.deepEqual(persistedResearch.metadata.citations, [{
        url: "https://example.gov/research", title: "Official research",
        startIndex: 18, endIndex: 21,
      }]);

      let visionCalls = 0;
      let visionProviderMessages;
      provider.streamReply = async function* visionStream({ messages, signal }) {
        visionCalls += 1;
        visionProviderMessages = messages;
        assert.equal(signal.aborted, false);
        const citation = { url: "https://example.gov/vision", title: "Visual guidance" };
        yield { type: "research", status: "searching" };
        yield { type: "delta", delta: "I can compare both images." };
        yield { type: "citation", citation };
        yield { type: "completed", providerResponseId: "resp_vision",
          model: "mock-vision", usage: { totalTokens: 10 }, webSearchUsed: true,
          citations: [citation] };
      };
      const visionRequestId = randomUUID();
      const visionBody = { requestId: visionRequestId, images: [
        visionImage, { ...visionImage, name: "comparison.png" },
      ] };
      const visionResponse = await request(
        `/ai/conversations/${conversation.id}/messages/stream`, {
          method: "POST", headers: headersFor(0), body: JSON.stringify(visionBody),
        }
      );
      assert.equal(visionResponse.status, 200);
      const visionEvents = streamEvents(await visionResponse.text());
      assert.deepEqual(visionEvents.map(({ event }) => event), [
        "message.started", "research.status", "message.delta", "message.citation",
        "message.completed",
      ]);
      assert.equal(visionProviderMessages.at(-1).content, "");
      assert.equal(visionProviderMessages.at(-1).images.length, 2);
      assert.ok(visionProviderMessages.at(-1).images
        .every(({ dataUrl }) => dataUrl === visionImage.dataUrl));
      assert.doesNotMatch(JSON.stringify(visionEvents), /data:image|iVBORw0/);
      const visionExchange = visionEvents.at(-1).data;
      assert.equal(visionExchange.userMessage.metadata.imageCount, 2);
      assert.equal(visionExchange.assistantMessage.metadata.visionUsed, true);
      assert.equal(visionExchange.assistantMessage.metadata.webSearchUsed, true);
      assert.equal(visionExchange.assistantMessage.metadata.citations.length, 1);
      const visionRetry = await request(
        `/ai/conversations/${conversation.id}/messages/stream`, {
          method: "POST", headers: headersFor(0), body: JSON.stringify(visionBody),
        }
      );
      const visionRetryEvents = streamEvents(await visionRetry.text());
      assert.deepEqual(visionRetryEvents.map(({ event }) => event), [
        "message.started", "message.completed",
      ]);
      assert.equal(visionRetryEvents.at(-1).data.duplicate, true);
      assert.equal(visionCalls, 1);
      const reopenedVision = await request(`/ai/conversations/${conversation.id}`, {
        headers: headersFor(0),
      });
      const reopenedVisionMessages = (await reopenedVision.json()).data.messages;
      const visionUser = reopenedVisionMessages.find(({ clientRequestId }) =>
        clientRequestId === visionRequestId);
      const visionAssistant = reopenedVisionMessages.find(({ replyToMessageId }) =>
        replyToMessageId === visionUser.id);
      assert.deepEqual(visionUser.metadata.images.map(({ name }) => name), [
        "form.png", "comparison.png",
      ]);
      assert.equal(visionAssistant.metadata.visionUsed, true);
      assert.doesNotMatch(JSON.stringify(reopenedVisionMessages), /data:image|iVBORw0/);

      const invalidVisionBodies = [
        { requestId: randomUUID(), images: [{ name: "bad.pdf",
          dataUrl: "data:application/pdf;base64,AAAA" }] },
        { requestId: randomUUID(), images: [{ name: "bad.png",
          dataUrl: "data:image/png;base64,%%%" }] },
        { requestId: randomUUID(), images: [{ name: "fake.png",
          dataUrl: "data:image/png;base64,bm90LWEtcG5n" }] },
        { requestId: randomUUID(), images: [{ ...visionImage, name: "../private.png" }] },
        { requestId: randomUUID(), images: [{ name: "remote.png",
          dataUrl: "http://169.254.169.254/latest/meta-data" }] },
        { requestId: randomUUID(), images: Array.from({ length: 5 }, (_, index) => ({
          ...visionImage, name: `${index}.png`,
        })) },
      ];
      for (const body of invalidVisionBodies) {
        const invalid = await request(`/ai/conversations/${conversation.id}/messages/stream`, {
          method: "POST", headers: headersFor(0), body: JSON.stringify(body),
        });
        assert.equal(invalid.status, 422);
        assert.doesNotMatch(await invalid.text(), /data:image|169\.254|private\.png/);
      }
      const oversizedBytes = Buffer.alloc(2 * 1024 * 1024 + 1);
      oversizedBytes.set([0xff, 0xd8, 0xff]);
      const oversizedVision = await request(
        `/ai/conversations/${conversation.id}/messages/stream`, {
          method: "POST", headers: headersFor(0), body: JSON.stringify({
            requestId: randomUUID(), images: [{ name: "large.jpg",
              dataUrl: `data:image/jpeg;base64,${oversizedBytes.toString("base64")}` }],
          }),
        }
      );
      assert.equal(oversizedVision.status, 422);

      assert.equal((await request(`/ai/conversations/${conversation.id}/messages/stream`, {
        method: "POST", headers: noCsrf,
        body: JSON.stringify({ requestId: randomUUID(), content: "No CSRF stream" }),
      })).status, 403);
      assert.equal((await request(`/ai/conversations/${conversation.id}/messages/stream`, {
        method: "POST", headers: headersFor(1),
        body: JSON.stringify({ requestId: randomUUID(), content: "Not mine" }),
      })).status, 404);
      assert.equal((await request(`/ai/conversations/${conversation.id}/messages/stream`, {
        method: "POST", headers: headersFor(0),
        body: JSON.stringify({ requestId: randomUUID(), content: "x".repeat(8001) }),
      })).status, 422);

      const streamFailureId = randomUUID();
      provider.streamReply = async function* failedStream() {
        yield { type: "delta", delta: "Incomplete" };
        throw new Error("raw stream provider secret");
      };
      const streamFailure = await request(
        `/ai/conversations/${conversation.id}/messages/stream`, {
          method: "POST", headers: headersFor(0), body: JSON.stringify({
            requestId: streamFailureId, content: "Fail safely",
          }),
        }
      );
      const failureEvents = streamEvents(await streamFailure.text());
      assert.deepEqual(failureEvents.map(({ event }) => event), [
        "message.started", "message.delta", "message.error",
      ]);
      assert.equal(failureEvents.at(-1).data.code, "AI_UNAVAILABLE");
      assert.doesNotMatch(JSON.stringify(failureEvents), /provider secret|raw stream/i);
      const failedRows = await pool.query(`SELECT role FROM ai_messages
        WHERE organization_id=? AND conversation_id=? AND
          (client_request_id=? OR reply_to_message_id=(SELECT id FROM ai_messages
            WHERE organization_id=? AND user_id=? AND client_request_id=?))`, [
        organizations[0], conversation.id, streamFailureId,
        organizations[0], users[0], streamFailureId,
      ]);
      assert.deepEqual(failedRows.rows.map(({ role }) => role), ["user"]);

      const cancellationId = randomUUID();
      let serverObservedAbort = false;
      provider.streamReply = async function* cancellableStream({ signal }) {
        yield { type: "delta", delta: "Partial" };
        await new Promise((resolve, reject) => {
          if (signal.aborted) {
            serverObservedAbort = true;
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
            return;
          }
          signal.addEventListener("abort", () => {
            serverObservedAbort = true;
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          }, { once: true });
        });
      };
      const cancellation = new AbortController();
      const cancellingResponse = await request(
        `/ai/conversations/${conversation.id}/messages/stream`, {
          method: "POST", headers: headersFor(0), signal: cancellation.signal,
          body: JSON.stringify({ requestId: cancellationId, content: "Cancel safely",
            images: [visionImage] }),
        }
      );
      const reader = cancellingResponse.body.getReader();
      await reader.read();
      cancellation.abort();
      await reader.read().catch(() => {});
      for (let attempt = 0; attempt < 20 && !serverObservedAbort; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.equal(serverObservedAbort, true);
      const cancelledRows = await pool.query(`SELECT role FROM ai_messages
        WHERE organization_id=? AND conversation_id=? AND
          (client_request_id=? OR reply_to_message_id=(SELECT id FROM ai_messages
            WHERE organization_id=? AND user_id=? AND client_request_id=?))`, [
        organizations[0], conversation.id, cancellationId,
        organizations[0], users[0], cancellationId,
      ]);
      assert.deepEqual(cancelledRows.rows.map(({ role }) => role), ["user"]);

      const otherCreated = await request("/ai/conversations", {
        method: "POST", headers: headersFor(2), body: "{}",
      });
      assert.equal(otherCreated.status, 201);
      const otherConversation = (await otherCreated.json()).data;
      assert.equal((await request(`/ai/conversations/${otherConversation.id}`, {
        headers: headersFor(0),
      })).status, 404);

      const sdp = "v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";
      const voiceBody = JSON.stringify({ conversationId: conversation.id, sdp });
      assert.equal((await request("/ai/voice/session", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: voiceBody,
      })).status, 401);
      assert.equal((await request("/ai/voice/session", {
        method: "POST", headers: noCsrf, body: voiceBody,
      })).status, 403);
      assert.equal((await request("/ai/voice/session", {
        method: "POST", headers: headersFor(1), body: voiceBody,
      })).status, 404);
      assert.equal((await request("/ai/voice/session", {
        method: "POST", headers: { ...headersFor(0),
          "X-Organization-Id": organizations[1] }, body: voiceBody,
      })).status, 403);

      const voiceResponse = await request("/ai/voice/session", {
        method: "POST", headers: headersFor(0), body: voiceBody,
      });
      assert.equal(voiceResponse.status, 201);
      const voiceSession = (await voiceResponse.json()).data;
      assert.match(voiceSession.sdp, /^v=0/);
      assert.equal(voiceSession.maxDurationSeconds, 600);
      assert.doesNotMatch(JSON.stringify(voiceSession), /OPENAI|api[_ -]?key|instructions/i);
      assert.equal(voiceProviderCalls, 1);
      assert.equal((await request("/ai/voice/session", {
        method: "POST", headers: headersFor(0), body: voiceBody,
      })).status, 409);
      assert.equal((await request("/ai/voice/session", {
        method: "POST", headers: headersFor(0), body: JSON.stringify({
          conversationId: conversation.id, sdp: "not-sdp",
        }),
      })).status, 422);

      const voiceTurn = { sessionId: voiceSession.sessionId, turnId: randomUUID(),
        userTranscript: "How should I warm up?",
        assistantTranscript: "Start with five easy minutes." };
      assert.equal((await request(`/ai/conversations/${conversation.id}/voice/turns`, {
        method: "POST", headers: noCsrf, body: JSON.stringify(voiceTurn),
      })).status, 403);
      assert.equal((await request(`/ai/conversations/${conversation.id}/voice/turns`, {
        method: "POST", headers: headersFor(1), body: JSON.stringify(voiceTurn),
      })).status, 404);
      const storedVoice = await request(`/ai/conversations/${conversation.id}/voice/turns`, {
        method: "POST", headers: headersFor(0), body: JSON.stringify(voiceTurn),
      });
      assert.equal(storedVoice.status, 201);
      assert.equal((await request(`/ai/conversations/${conversation.id}/voice/turns`, {
        method: "POST", headers: headersFor(0), body: JSON.stringify(voiceTurn),
      })).status, 200);
      const voiceRows = await pool.query(`SELECT role, content, metadata_json AS metadata
        FROM ai_messages WHERE organization_id=? AND conversation_id=? AND
          (client_request_id=? OR reply_to_message_id=(SELECT id FROM ai_messages
            WHERE organization_id=? AND user_id=? AND client_request_id=?))
        ORDER BY created_at`, [organizations[0], conversation.id, voiceTurn.turnId,
        organizations[0], users[0], voiceTurn.turnId]);
      assert.deepEqual(voiceRows.rows.map(({ role }) => role), ["user", "assistant"]);
      assert.doesNotMatch(JSON.stringify(voiceRows.rows), /base64|audio[_ -]?chunk|raw[_ -]?event/i);

      assert.equal((await request(`/ai/voice/session/${voiceSession.sessionId}`, {
        method: "DELETE", headers: headersFor(1),
      })).status, 404);
      assert.equal((await request(`/ai/voice/session/${voiceSession.sessionId}`, {
        method: "DELETE", headers: headersFor(0),
      })).status, 204);
      assert.equal((await request(`/ai/conversations/${conversation.id}/voice/turns`, {
        method: "POST", headers: headersFor(0), body: JSON.stringify({
          ...voiceTurn, turnId: randomUUID(),
        }),
      })).status, 404);

      const finalAllowedSession = await request("/ai/voice/session", {
        method: "POST", headers: headersFor(0), body: voiceBody,
      });
      assert.equal(finalAllowedSession.status, 201);
      const finalAllowed = (await finalAllowedSession.json()).data;
      assert.equal((await request(`/ai/voice/session/${finalAllowed.sessionId}`, {
        method: "DELETE", headers: headersFor(0),
      })).status, 204);
      assert.equal((await request("/ai/voice/session", {
        method: "POST", headers: headersFor(0), body: voiceBody,
      })).status, 429);

      const removed = await request(`/ai/conversations/${conversation.id}`, {
        method: "DELETE", headers: headersFor(0),
      });
      assert.equal(removed.status, 204);
      assert.equal((await request(`/ai/conversations/${conversation.id}`, {
        headers: headersFor(0),
      })).status, 404);
    } finally {
      provider.generateReply = originalGenerateReply;
      provider.streamReply = originalStreamReply;
      provider.createAgentResponse = originalCreateAgentResponse;
      provider.createGeminiAgentResponse = originalCreateGeminiAgentResponse;
      provider.generateGeminiReply = originalGenerateGeminiReply;
      provider.streamGeminiReply = originalStreamGeminiReply;
      voiceProvider.createSession = originalCreateVoiceSession;
      try {
        await pool.query("DELETE FROM ai_messages WHERE organization_id IN (?,?)", organizations);
        await pool.query("DELETE FROM ai_conversations WHERE organization_id IN (?,?)", organizations);
        await pool.query("DELETE FROM security_audit_logs WHERE organization_id IN (?,?)", organizations);
        await pool.query(`DELETE FROM user_sessions WHERE user_id IN (${users.map(() => "?").join(",")})`, users);
        await pool.query(`DELETE FROM organization_memberships WHERE user_id IN (${users.map(() => "?").join(",")})`, users);
        await pool.query(`DELETE FROM user_credentials WHERE user_id IN (${users.map(() => "?").join(",")})`, users);
        await pool.query(`DELETE FROM users WHERE id IN (${users.map(() => "?").join(",")})`, users);
        await pool.query("DELETE FROM organizations WHERE id IN (?,?)", organizations);
      } finally {
        server.closeAllConnections?.();
        await new Promise((resolve) => server.close(resolve));
      }
    }
  });
