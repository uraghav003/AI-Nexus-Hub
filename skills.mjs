import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAX_SKILL_CHARS = 6000;
const SKILLS_CACHE_TTL_MS = 30_000;

let cachedSkills = null;
let cachedAt = 0;

// This project's skills and PC skills loaded together as one unified skill registry.
// On a name clash the first root wins. NEXUS_PC_SKILLS=off disables PC skills.
function getSkillRoots() {
  const roots = [
    { source: "workspace", dir: path.join(__dirname, ".agents", "skills") },
  ];
  if ((process.env.NEXUS_PC_SKILLS || "").trim().toLowerCase() === "off") {
    return roots;
  }
  const home = os.homedir();
  const gemini = path.join(home, ".gemini", "config");
  const dirs = [
    path.join(home, ".claude", "skills"),
    path.join(home, ".agents", "skills"),
    path.join(gemini, "skills"),
  ];
  try {
    for (const plugin of fs.readdirSync(path.join(gemini, "plugins"))) {
      dirs.push(path.join(gemini, "plugins", plugin, "skills"));
    }
  } catch {
    // No Gemini plugins on this PC
  }
  return [...roots, ...dirs.map((dir) => ({ source: "pc", dir }))];
}

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { meta: {}, body: raw.trim() };
  }
  const meta = {};
  const lines = match[1].split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    // "description: >" puts the text on the indented lines below it.
    if (/^[>|][+-]?\s*$/.test(kv[2])) {
      const rest = lines.slice(i + 1);
      const end = rest.findIndex((l) => /^\S/.test(l));
      kv[2] = (end < 0 ? rest : rest.slice(0, end))
        .map((l) => l.trim())
        .filter(Boolean)
        .join(" ");
    }
    meta[kv[1].trim()] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return { meta, body: match[2].trim() };
}

export function listSkills({ force = false } = {}) {
  if (!force && cachedSkills && Date.now() - cachedAt < SKILLS_CACHE_TTL_MS) {
    return cachedSkills;
  }

  const byKey = new Map();

  for (const { source, dir } of getSkillRoots()) {
    if (!fs.existsSync(dir)) continue;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    const queue = entries
      .filter((e) => e.isDirectory() || e.isSymbolicLink())
      .map((e) => ({ name: e.name, dir: path.join(dir, e.name), depth: 0 }));
    while (queue.length) {
      const entry = queue.shift();
      if (entry.depth < 3) {
        try {
          for (const child of fs.readdirSync(entry.dir, {
            withFileTypes: true,
          })) {
            if (child.isDirectory() && child.name !== "references")
              queue.push({
                name: child.name,
                dir: path.join(entry.dir, child.name),
                depth: entry.depth + 1,
              });
          }
        } catch {
          /* skip */
        }
      }
      const skillFile = path.join(entry.dir, "SKILL.md");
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

  cachedSkills = [...byKey.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  cachedAt = Date.now();
  return cachedSkills;
}

export function getSkillContent(nameOrId) {
  const target = String(nameOrId || "")
    .trim()
    .toLowerCase();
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
    const target = String(raw || "")
      .trim()
      .toLowerCase();
    if (!target) continue;
    const match = all.find(
      (s) => s.name.toLowerCase() === target || s.id.toLowerCase() === target,
    );
    if (!match || seen.has(match.path)) continue;
    seen.add(match.path);
    try {
      const { body } = parseFrontmatter(fs.readFileSync(match.path, "utf8"));
      if (body) {
        blocks.push(`[SKILL: ${match.name}]\n${body.slice(0, 2000)}`);
      }
    } catch {
      // Skip unreadable skill files
    }
    if (blocks.length >= 3) break;
  }

  return blocks.join("\n\n");
}
