const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const validation = require("../src/modules/ai/ai.validation");
const memoryRepository = require("../src/modules/ai/ai.memory.repository");
const { createMemoryService, ALLOWED_CATEGORIES } = require("../src/modules/ai/ai.memory.service");
const { READ_ONLY_TOOLS, executeGymFlowTool } = require("../src/modules/ai/ai.tools");
const memoryMigration = require("../migrations/009_personal_memory");

function req(query = {}, body = {}, params = {}) {
  return { query, body, params };
}

test("migration 009_personal_memory creates and drops ai_memories table reversibly", async () => {
  const executedQueries = [];
  const client = {
    async query(sql) {
      executedQueries.push(sql);
      return { rows: [] };
    },
  };

  await memoryMigration.up(client);
  assert.equal(executedQueries.length, 1);
  assert.ok(executedQueries[0].includes("CREATE TABLE IF NOT EXISTS ai_memories"));

  await memoryMigration.down(client);
  assert.equal(executedQueries.length, 2);
  assert.ok(executedQueries[1].includes("DROP TABLE IF EXISTS ai_memories"));
});

test("memory validation accepts valid create/update requests and enforces limits", () => {
  const validCreate = validation.validateMemoryCreate(req({}, {
    category: "goals",
    memoryKey: "Fitness Goal",
    memoryValue: "Attend gym 4 times per week",
  }));
  assert.equal(validCreate.body.category, "goals");
  assert.equal(validCreate.body.memoryKey, "Fitness Goal");

  const longKey = "a".repeat(121);
  assert.throws(
    () => validation.validateMemoryCreate(req({}, { category: "goals", memoryKey: longKey, memoryValue: "val" })),
    (err) => err.status === 422 && Boolean(err.fields?.memoryKey)
  );

  const longVal = "b".repeat(1001);
  assert.throws(
    () => validation.validateMemoryCreate(req({}, { category: "goals", memoryKey: "key", memoryValue: longVal })),
    (err) => err.status === 422 && Boolean(err.fields?.memoryValue)
  );

  assert.throws(
    () => validation.validateMemoryCreate(req({}, { category: "invalid_cat", memoryKey: "k", memoryValue: "v" })),
    (err) => err.status === 422 && Boolean(err.fields?.category)
  );
});

test("memory service handles CRUD, tenant isolation, and limits", async () => {
  const memoryStore = new Map();

  const repo = {
    async listMemories({ organizationId, userId, category }) {
      return Array.from(memoryStore.values()).filter(
        (m) => m.organizationId === organizationId && m.userId === userId && !m.deletedAt && (!category || m.category === category)
      );
    },
    async countMemories(organizationId, userId) {
      return (await this.listMemories({ organizationId, userId })).length;
    },
    async findMemory(organizationId, userId, id) {
      const m = memoryStore.get(id);
      return m && m.organizationId === organizationId && m.userId === userId && !m.deletedAt ? m : null;
    },
    async findMemoryByKey(organizationId, userId, category, key) {
      return Array.from(memoryStore.values()).find(
        (m) => m.organizationId === organizationId && m.userId === userId && m.category === category && m.memoryKey === key && !m.deletedAt
      ) || null;
    },
    async createMemory({ organizationId, userId, category, memoryKey, memoryValue, source, importance }) {
      const id = randomUUID();
      const m = { id, organizationId, userId, category, memoryKey, memoryValue, source, importance, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      memoryStore.set(id, m);
      return m;
    },
    async updateMemory({ organizationId, userId, memoryId, category, memoryKey, memoryValue, importance }) {
      const m = await this.findMemory(organizationId, userId, memoryId);
      if (!m) return null;
      m.category = category;
      m.memoryKey = memoryKey;
      m.memoryValue = memoryValue;
      m.importance = importance;
      m.updatedAt = new Date().toISOString();
      return m;
    },
    async deleteMemory(organizationId, userId, memoryId) {
      const m = await this.findMemory(organizationId, userId, memoryId);
      if (!m) return false;
      m.deletedAt = new Date().toISOString();
      return true;
    },
    async clearMemories(organizationId, userId) {
      const active = await this.listMemories({ organizationId, userId });
      for (const m of active) m.deletedAt = new Date().toISOString();
      return active.length;
    },
  };

  const service = createMemoryService({ repository: repo });
  const org1 = randomUUID();
  const user1 = randomUUID();
  const user2 = randomUUID();

  const created = await service.createMemory({
    organizationId: org1,
    userId: user1,
    input: { category: "profile", memoryKey: "Name", memoryValue: "Ahmed" },
  });
  assert.equal(created.memoryValue, "Ahmed");

  const listUser1 = await service.listMemories({ organizationId: org1, userId: user1 });
  assert.equal(listUser1.total, 1);

  const listUser2 = await service.listMemories({ organizationId: org1, userId: user2 });
  assert.equal(listUser2.total, 0, "Cross-user memory leakage must be denied");

  const updated = await service.updateMemory({
    organizationId: org1,
    userId: user1,
    memoryId: created.id,
    input: { memoryValue: "Ahmed Khan" },
  });
  assert.equal(updated.memoryValue, "Ahmed Khan");

  await service.deleteMemory({ organizationId: org1, userId: user1, memoryId: created.id });
  const afterDelete = await service.listMemories({ organizationId: org1, userId: user1 });
  assert.equal(afterDelete.total, 0, "Deleted memory must no longer appear in active list");
});

test("memory service bounded retrieval formats relevant memories and extracts explicit commands", async () => {
  const repo = {
    async listMemories() {
      return [
        { id: "1", category: "profile", memoryKey: "Name", memoryValue: "Ahmed", importance: 1 },
        { id: "2", category: "goals", memoryKey: "Fitness Goal", memoryValue: "Lose weight", importance: 2 },
      ];
    },
  };

  const service = createMemoryService({ repository: repo });

  const context = await service.getRelevantMemoryContext({
    organizationId: "org-1",
    userId: "user-1",
    prompt: "What is my fitness goal?",
  });

  assert.equal(context.count, 2);
  assert.ok(context.text.includes("[Personal Memories]"));
  assert.ok(context.text.includes("Fitness Goal: Lose weight"));

  const cmdSave = service.extractExplicitMemoryCommand("Remember that my name is Ahmed");
  assert.equal(cmdSave.action, "save");
  assert.equal(cmdSave.category, "profile");
  assert.equal(cmdSave.value, "Ahmed");
});

test("GymFlow read-only tools catalog specifies 5 tools and executes parameterized queries safely", async () => {
  assert.equal(READ_ONLY_TOOLS.length, 5);
  const toolNames = READ_ONLY_TOOLS.map((t) => t.function.name);
  assert.ok(toolNames.includes("get_member_summary"));
  assert.ok(toolNames.includes("get_attendance_summary"));
  assert.ok(toolNames.includes("get_subscription_summary"));
  assert.ok(toolNames.includes("get_recent_activity_summary"));
  assert.ok(toolNames.includes("get_member_attendance"));

  const mockDb = {
    async query(sql, params) {
      assert.ok(sql.trim().toUpperCase().startsWith("SELECT"), "GymFlow tools MUST execute read-only SELECT queries only");
      if (sql.includes("gym_members")) {
        return { rows: [{ totalMembers: 150, activeMembers: 140, inactiveMembers: 10, joinedPast30Days: 12 }] };
      }
      if (sql.includes("attendance_check_ins")) {
        return { rows: [{ checkInsToday: 25, checkInsThisWeek: 180, checkInsThisMonth: 720 }] };
      }
      if (sql.includes("member_subscriptions")) {
        return { rows: [{ totalSubscriptions: 140, activeSubscriptions: 135, expiringNext7Days: 5 }] };
      }
      return { rows: [] };
    },
  };

  const memberSummary = await executeGymFlowTool({ organizationId: "org-1", toolName: "get_member_summary" }, mockDb);
  assert.equal(memberSummary.totalMembers, 150);
  assert.equal(memberSummary.activeMembers, 140);

  const attendanceSummary = await executeGymFlowTool({ organizationId: "org-1", toolName: "get_attendance_summary" }, mockDb);
  assert.equal(attendanceSummary.checkInsToday, 25);

  const subSummary = await executeGymFlowTool({ organizationId: "org-1", toolName: "get_subscription_summary" }, mockDb);
  assert.equal(subSummary.activeSubscriptions, 135);
});
