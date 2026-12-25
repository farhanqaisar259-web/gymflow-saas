const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createVoiceService } = require("../src/modules/ai/ai.voice.service");

function validSdp() {
  return "v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";
}

test("video sessions fail honestly before camera data or provider calls are used", async () => {
  const organizationId = randomUUID();
  const user = { id: randomUUID(), displayName: "Video User" };
  const conversation = { id: randomUUID(), title: "Video chat" };
  const data = {
    findConversation: async (org, member, id) =>
      org === organizationId && member === user.id && id === conversation.id ? conversation : null,
    listRecentMessages: async () => [],
    findUserMessageByRequest: async () => null,
    findAssistantForMessage: async () => null,
    createUserMessage: async (input) => ({ id: randomUUID(), conversationId: input.conversationId, content: input.content }),
    createAssistantMessage: async (input) => ({ id: randomUUID(), conversationId: input.conversationId, content: input.content }),
    generateTitle: async () => {},
    touchConversation: async () => {},
  };
  let providerCalls = 0;
  const provider = { createSession: async () => { providerCalls += 1; return {}; } };
  const service = createVoiceService({ repository: data, provider, durationSeconds: 600 });
  await assert.rejects(() => service.createSession({
    organizationId,
    user,
    input: { conversationId: conversation.id, sdp: validSdp() },
    video: true,
  }), { code: "AI_VIDEO_UNSUPPORTED", status: 501 });
  assert.equal(providerCalls, 0);
});
