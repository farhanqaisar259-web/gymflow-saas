const { AppError, ConflictError, NotFoundError } = require("../../shared/errors");
const repository = require("./ai.memory.repository");

const MAX_MEMORIES_PER_USER = 100;
const MAX_KEY_LENGTH = 120;
const MAX_VALUE_LENGTH = 1000;
const ALLOWED_CATEGORIES = new Set([
  "profile", "preferences", "goals", "routines", "interests", "context", "ai_preferences",
]);

function notFound() {
  return new NotFoundError("The memory was not found.");
}

function createMemoryService(dependencies = {}) {
  const data = dependencies.repository || repository;

  async function listMemories({ organizationId, userId, query = {} }) {
    const items = await data.listMemories({
      organizationId,
      userId,
      category: query.category || undefined,
    });
    return { items, total: items.length };
  }

  async function createMemory({ organizationId, userId, input }) {
    const count = await data.countMemories(organizationId, userId);
    if (count >= MAX_MEMORIES_PER_USER) {
      throw new ConflictError(`You can store at most ${MAX_MEMORIES_PER_USER} personal memories.`);
    }

    const category = input.category || "context";
    if (!ALLOWED_CATEGORIES.has(category)) {
      throw new AppError({ status: 400, code: "INVALID_CATEGORY", message: "Invalid memory category." });
    }

    const memoryKey = String(input.memoryKey || "").trim();
    const memoryValue = String(input.memoryValue || "").trim();

    if (!memoryKey || memoryKey.length > MAX_KEY_LENGTH) {
      throw new AppError({ status: 400, code: "INVALID_KEY", message: `Memory key is required (max ${MAX_KEY_LENGTH} chars).` });
    }
    if (!memoryValue || memoryValue.length > MAX_VALUE_LENGTH) {
      throw new AppError({ status: 400, code: "INVALID_VALUE", message: `Memory value is required (max ${MAX_VALUE_LENGTH} chars).` });
    }

    const existing = await data.findMemoryByKey(organizationId, userId, category, memoryKey);
    if (existing) {
      return data.updateMemory({
        organizationId,
        userId,
        memoryId: existing.id,
        category,
        memoryKey,
        memoryValue,
        importance: input.importance || 1,
      });
    }

    return data.createMemory({
      organizationId,
      userId,
      category,
      memoryKey,
      memoryValue,
      source: input.source || "user_explicit",
      importance: input.importance || 1,
    });
  }

  async function updateMemory({ organizationId, userId, memoryId, input }) {
    const existing = await data.findMemory(organizationId, userId, memoryId);
    if (!existing) throw notFound();

    const category = input.category || existing.category;
    if (!ALLOWED_CATEGORIES.has(category)) {
      throw new AppError({ status: 400, code: "INVALID_CATEGORY", message: "Invalid memory category." });
    }

    const memoryKey = String(input.memoryKey || existing.memoryKey).trim();
    const memoryValue = String(input.memoryValue || existing.memoryValue).trim();

    if (!memoryKey || memoryKey.length > MAX_KEY_LENGTH) {
      throw new AppError({ status: 400, code: "INVALID_KEY", message: `Memory key is required (max ${MAX_KEY_LENGTH} chars).` });
    }
    if (!memoryValue || memoryValue.length > MAX_VALUE_LENGTH) {
      throw new AppError({ status: 400, code: "INVALID_VALUE", message: `Memory value is required (max ${MAX_VALUE_LENGTH} chars).` });
    }

    const updated = await data.updateMemory({
      organizationId,
      userId,
      memoryId,
      category,
      memoryKey,
      memoryValue,
      importance: input.importance ?? existing.importance,
    });
    if (!updated) throw notFound();
    return updated;
  }

  async function deleteMemory({ organizationId, userId, memoryId }) {
    const deleted = await data.deleteMemory(organizationId, userId, memoryId);
    if (!deleted) throw notFound();
  }

  async function clearMemories({ organizationId, userId }) {
    const count = await data.clearMemories(organizationId, userId);
    return { clearedCount: count };
  }

  async function getRelevantMemoryContext({ organizationId, userId, prompt = "" }) {
    const memories = await data.listMemories({ organizationId, userId });
    if (!memories.length) return { text: "", count: 0 };

    const lowerPrompt = prompt.toLowerCase();
    const scored = memories.map((mem) => {
      let score = 1;
      const keyLower = mem.memoryKey.toLowerCase();
      const valLower = mem.memoryValue.toLowerCase();
      if (lowerPrompt.includes(keyLower) || keyLower.includes("name") || keyLower.includes("preference") || keyLower.includes("goal")) {
        score += 3;
      }
      if (lowerPrompt.includes(valLower)) {
        score += 2;
      }
      return { mem, score };
    });

    scored.sort((a, b) => b.score - a.score || b.mem.importance - a.mem.importance);

    const selected = scored.slice(0, 10).map(({ mem }) => mem);
    const lines = selected.map((m) => `- [${m.category}] ${m.memoryKey}: ${m.memoryValue}`);

    return {
      text: lines.length ? `[Personal Memories]\n${lines.join("\n")}` : "",
      count: lines.length,
      memories: selected,
    };
  }

  function extractExplicitMemoryCommand(prompt = "") {
    const text = prompt.trim();
    if (!text) return null;

    const lower = text.toLowerCase();

    const rememberMatch = text.match(/remember\s+that\s+(.*)/i) || text.match(/remember\s+(.*)/i);
    if (rememberMatch) {
      const statement = rememberMatch[1].trim();
      if (/my name is ([a-zA-Z\s]+)/i.test(statement)) {
        const name = statement.match(/my name is ([a-zA-Z\s]+)/i)[1].trim();
        return { action: "save", category: "profile", key: "Name", value: name };
      }
      if (/my goal is (.*)/i.test(statement)) {
        const goal = statement.match(/my goal is (.*)/i)[1].trim();
        return { action: "save", category: "goals", key: "Fitness Goal", value: goal };
      }
      if (/i prefer (.*)/i.test(statement)) {
        const pref = statement.match(/i prefer (.*)/i)[1].trim();
        return { action: "save", category: "preferences", key: "Preference", value: `Prefers ${pref}` };
      }
      return { action: "save", category: "context", key: "Context Note", value: statement };
    }

    const forgetMatch = text.match(/forget\s+(my\s+)?(.*)/i);
    if (forgetMatch) {
      const target = forgetMatch[2].trim().toLowerCase();
      return { action: "forget", target };
    }

    return null;
  }

  return {
    listMemories,
    createMemory,
    updateMemory,
    deleteMemory,
    clearMemories,
    getRelevantMemoryContext,
    extractExplicitMemoryCommand,
  };
}

module.exports = createMemoryService();
module.exports.createMemoryService = createMemoryService;
module.exports.ALLOWED_CATEGORIES = ALLOWED_CATEGORIES;
module.exports.MAX_MEMORIES_PER_USER = MAX_MEMORIES_PER_USER;
