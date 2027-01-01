import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MEMORY_PATH = path.join(__dirname, "memory.json");
const MAX_RULES = 50;
const MAX_LEARNINGS_PER_DAY = 30;
const MAX_DAYS_KEPT = 30;
const MAX_PROMPT_CHARS = 1200;

function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function getMemoryPath() {
  return process.env.NEXUS_MEMORY_PATH || DEFAULT_MEMORY_PATH;
}

function emptyMemory() {
  return {
    version: 1,
    rules: [],
    daily: {},
    updatedAt: new Date().toISOString(),
  };
}

export function loadMemory() {
  const filePath = getMemoryPath();
  try {
    if (!fs.existsSync(filePath)) return emptyMemory();
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return {
      version: 1,
      rules: Array.isArray(raw?.rules) ? raw.rules : [],
      daily: raw?.daily && typeof raw.daily === "object" ? raw.daily : {},
      updatedAt:
        typeof raw?.updatedAt === "string"
          ? raw.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return emptyMemory();
  }
}

export function saveMemory(mem) {
  const filePath = getMemoryPath();
  const safe = {
    version: 1,
    rules: Array.isArray(mem?.rules) ? mem.rules.slice(-MAX_RULES) : [],
    daily: mem?.daily && typeof mem.daily === "object" ? mem.daily : {},
    updatedAt: new Date().toISOString(),
  };
  const dayKeys = Object.keys(safe.daily).sort();
  while (dayKeys.length > MAX_DAYS_KEPT) {
    const oldest = dayKeys.shift();
    if (oldest) delete safe.daily[oldest];
  }
  fs.writeFileSync(filePath, JSON.stringify(safe, null, 2), "utf8");
  return safe;
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function normalizeText(text) {
  return String(text || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

export function addRule(rawText, source = "user") {
  const text = normalizeText(rawText);
  if (!text) return null;
  const mem = loadMemory();
  const exists = mem.rules.find(
    (r) => r.text.toLowerCase() === text.toLowerCase(),
  );
  if (exists) return { entry: exists, created: false, memory: mem };

  const entry = {
    id: makeId("rule"),
    text,
    source,
    createdAt: new Date().toISOString(),
  };
  mem.rules.push(entry);
  const saved = saveMemory(mem);
  return { entry, created: true, memory: saved };
}

export function removeRule(id) {
  const mem = loadMemory();
  const before = mem.rules.length;
  mem.rules = mem.rules.filter((r) => r.id !== id);
  if (mem.rules.length === before) return { removed: false, memory: mem };
  return { removed: true, memory: saveMemory(mem) };
}

export function addDailyLearning(rawText, dateKey = todayKey()) {
  const text = normalizeText(rawText);
  if (!text) return null;
  const mem = loadMemory();
  const day = Array.isArray(mem.daily[dateKey]) ? mem.daily[dateKey] : [];
  const exists = day.find((l) => l.text.toLowerCase() === text.toLowerCase());
  if (exists) return { entry: exists, created: false, memory: mem };

  const entry = {
    id: makeId("lrn"),
    text,
    date: dateKey,
    createdAt: new Date().toISOString(),
  };
  day.push(entry);
  mem.daily[dateKey] = day.slice(-MAX_LEARNINGS_PER_DAY);
  const saved = saveMemory(mem);
  return { entry, created: true, memory: saved };
}

export function removeDailyLearning(id) {
  const mem = loadMemory();
  let removed = false;
  for (const key of Object.keys(mem.daily)) {
    if (!Array.isArray(mem.daily[key])) continue;
    const before = mem.daily[key].length;
    mem.daily[key] = mem.daily[key].filter((l) => l.id !== id);
    if (mem.daily[key].length !== before) removed = true;
    if (mem.daily[key].length === 0) delete mem.daily[key];
  }
  return { removed, memory: removed ? saveMemory(mem) : mem };
}

export function learnFromMessage(command) {
  const raw = String(command || "").trim();
  if (!raw || raw.startsWith("#"))
    return { rulesAdded: [], learningsAdded: [] };

  const rulesAdded = [];
  const learningsAdded = [];

  const rulePatterns = [
    /^(?:my\s+rule|rule|always\s+rule)\s*[:\-]\s*(.+)$/i,
    /^(?:from\s+now\s+on|always|never)\s+(.+)$/i,
  ];
  for (const pat of rulePatterns) {
    const m = raw.match(pat);
    if (m && m[1] && m[1].trim().length >= 4) {
      const ruleText = pat === rulePatterns[1] ? raw : m[1];
      const res = addRule(ruleText, "auto");
      if (res?.created) rulesAdded.push(res.entry);
      return { rulesAdded, learningsAdded };
    }
  }

  const rememberMatch = raw.match(
    /^(?:remember(?:\s+that)?|note(?:\s+that)?|i\s+prefer)\s*[:\-]?\s*(.+)$/i,
  );
  if (
    rememberMatch &&
    rememberMatch[1] &&
    rememberMatch[1].trim().length >= 3
  ) {
    const lrnText = /^i\s+prefer/i.test(raw) ? raw : rememberMatch[1];
    const res = addDailyLearning(lrnText);
    if (res?.created) learningsAdded.push(res.entry);
  }

  return { rulesAdded, learningsAdded };
}

export function getMemorySummary() {
  const mem = loadMemory();
  const today = todayKey();
  const recentLearnings = [];
  for (const date of Object.keys(mem.daily).sort().reverse()) {
    const items = Array.isArray(mem.daily[date]) ? mem.daily[date] : [];
    for (const item of [...items].reverse()) {
      recentLearnings.push({ ...item, date });
    }
  }
  return {
    today,
    rules: mem.rules,
    todayCount: Array.isArray(mem.daily[today]) ? mem.daily[today].length : 0,
    totalLearnings: recentLearnings.length,
    recentLearnings: recentLearnings.slice(0, 30),
    updatedAt: mem.updatedAt,
  };
}

export function buildMemoryPromptContext(maxChars = MAX_PROMPT_CHARS) {
  const mem = loadMemory();
  const lines = [];

  if (mem.rules.length > 0) {
    lines.push("Permanent user rules (NEVER forget or violate):");
    for (const r of mem.rules.slice(-15)) {
      lines.push(`- ${r.text}`);
    }
  }

  const recentDates = Object.keys(mem.daily).sort().slice(-3).reverse();
  const learnings = [];
  for (const d of recentDates) {
    const items = Array.isArray(mem.daily[d]) ? mem.daily[d] : [];
    for (const item of items.slice(-5).reverse()) {
      learnings.push(`- [${d}] ${item.text}`);
      if (learnings.length >= 6) break;
    }
    if (learnings.length >= 6) break;
  }

  if (learnings.length > 0) {
    lines.push("Recent daily learnings:");
    lines.push(...learnings);
  }

  return lines.join("\n").slice(0, maxChars);
}
