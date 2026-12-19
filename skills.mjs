import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_SKILL_CHARS = 6000;

function getSkillRoots() {
  const home = os.homedir();
  return [
    { source: "workspace", dir: path.join(__dirname, ".agents", "skills") },
    { source: "agents", dir: path.join(home, ".agents", "skills") },
    {
      source: "gemini",
      dir: path.join(home, ".gemini", "config", "skills"),
    },
  ];
}

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { meta: {}, body: raw.trim() };
  }
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    meta[kv[1].trim()] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return { meta, body: match[2].trim() };
}

export function listSkills() {
  const byKey = new Map();

  for (const { source, dir } of getSkillRoots()) {
    if (!fs.existsSync(dir)) continue;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const skillFile = path.join(dir, entry.name, "SKILL.md");
      if (!fs.existsSync(skillFile)) continue;
      try {
        const raw = fs.readFileSync(skillFile, "utf8");
        const { meta } = parseFrontmatter(raw);
        const name = meta.name || entry.name;
        const key = name.toLowerCase();
        if (byKey.has(key)) continue;
        byKey.set(key, {
          id: entry.name,
          name,
          description: meta.description || "",
          source,
          path: skillFile,
        });
      } catch {
        // Skip unreadable skill files
      }
    }
  }

  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function getSkillContent(nameOrId) {
  const target = String(nameOrId || "").trim().toLowerCase();
  if (!target) return null;
  const skill = listSkills().find(
    (s) => s.name.toLowerCase() === target || s.id.toLowerCase() === target,
  );
  if (!skill) return null;
  const raw = fs.readFileSync(skill.path, "utf8");
  const { body } = parseFrontmatter(raw);
  return {
    ...skill,
    content: body.slice(0, MAX_SKILL_CHARS),
    truncated: body.length > MAX_SKILL_CHARS,
  };
}

export function buildSkillPromptContext(selectedSkills = []) {
  if (!Array.isArray(selectedSkills) || selectedSkills.length === 0) return "";
  const all = listSkills();
  const blocks = [];
  const seen = new Set();

  for (const raw of selectedSkills) {
    const target = String(raw || "").trim().toLowerCase();
    if (!target) continue;
    const match = all.find(
      (s) => s.name.toLowerCase() === target || s.id.toLowerCase() === target,
    );
    if (!match || seen.has(match.path)) continue;
    seen.add(match.path);
    try {
      const { body } = parseFrontmatter(fs.readFileSync(match.path, "utf8"));
      if (body) {
        blocks.push(
          `[SKILL: ${match.name}]\n${body.slice(0, 2000)}`,
        );
      }
    } catch {
      // Skip unreadable skill files
    }
    if (blocks.length >= 3) break;
  }

  return blocks.join("\n\n");
}
