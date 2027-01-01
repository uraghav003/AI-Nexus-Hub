import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { listSkills } from "./skills.mjs";

const execFileAsync = promisify(execFile);
function normalizeBaseUrl(raw, fallback) {
  const val = (raw || fallback).trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(val) ? val : `http://${val}`;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(__dirname, ".env");

function getServiceUrls() {
  return {
    llamacppBase: normalizeBaseUrl(
      process.env.LLAMACPP_HOST,
      "http://127.0.0.1:11435",
    ),
    lmstudioBase: normalizeBaseUrl(
      process.env.LMSTUDIO_HOST,
      "http://127.0.0.1:1234",
    ),
    n8nBase: normalizeBaseUrl(
      process.env.N8N_BASE_URL,
      "http://127.0.0.1:5678",
    ),
  };
}

let lastReport = {
  status: "initializing",
  lastRunAt: null,
  checks: [],
  healed: [],
  localModels: [],
};

async function checkNodeSyntax(file) {
  const fullPath = path.join(__dirname, file);
  try {
    await execFileAsync(process.execPath, ["--check", fullPath], {
      timeout: 5000,
    });
    return { name: `syntax:${file}`, ok: true, detail: "valid ESM syntax" };
  } catch (err) {
    return {
      name: `syntax:${file}`,
      ok: false,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

let inFlight = null;

async function fetchOpenAICompatModels(baseUrl) {
  try {
    const res = await fetch(`${baseUrl}/v1/models`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { ok: false, models: [] };
    const data = await res.json();
    const models = Array.isArray(data?.data)
      ? data.data.map((m) => m.id).filter(Boolean)
      : [];
    return { ok: true, models };
  } catch {
    return { ok: false, models: [] };
  }
}

export async function runDoctor({ autoHeal = true } = {}) {
  if (inFlight) return inFlight;
  inFlight = runDoctorInternal({ autoHeal }).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function checkN8nHealth(n8nBase) {
  try {
    const res = await fetch(`${n8nBase}/healthz`, {
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// A corrupt data file reads as empty and is then overwritten by the next save,
// so set it aside to keep its contents recoverable.
function checkDataFiles(autoHeal, healed) {
  return ["plugins.json", "todos.json", "memory.json"].map((name) => {
    const filePath =
      name === "memory.json" && process.env.NEXUS_MEMORY_PATH
        ? process.env.NEXUS_MEMORY_PATH
        : path.join(__dirname, name);
    const check = { name: `data:${name}`, ok: true, detail: "valid" };
    try {
      if (!fs.existsSync(filePath)) return { ...check, detail: "not created" };
      JSON.parse(fs.readFileSync(filePath, "utf8"));
      return check;
    } catch (err) {
      if (!(err instanceof SyntaxError) || !autoHeal) {
        return { ...check, ok: false, detail: err.message };
      }
      const backup = `${filePath}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(filePath, backup);
      } catch (renameErr) {
        return { ...check, ok: false, detail: renameErr.message };
      }
      const detail = `corrupt file moved to ${path.basename(backup)}`;
      healed.push({ name: check.name, detail });
      return { ...check, detail };
    }
  });
}

async function runDoctorInternal({ autoHeal = true } = {}) {
  const { llamacppBase, lmstudioBase, n8nBase } = getServiceUrls();
  const checks = [];
  const healed = [];

  for (const file of [
    "server.mjs",
    "mcp-server.mjs",
    "doctor.mjs",
    "skills.mjs",
    "memory.mjs",
  ]) {
    checks.push(await checkNodeSyntax(file));
  }

  for (const required of ["NexusAIAgent.html", "package.json"]) {
    const exists = fs.existsSync(path.join(__dirname, required));
    checks.push({
      name: `file:${required}`,
      ok: exists,
      detail: exists ? "present" : "missing",
    });
  }

  checks.push(...checkDataFiles(autoHeal, healed));

  const [llamacpp, lmstudio] = await Promise.all([
    fetchOpenAICompatModels(llamacppBase),
    fetchOpenAICompatModels(lmstudioBase),
  ]);
  const hasOtherProvider = Boolean(
    lmstudio.models.length ||
      process.env.GEMINI_API_KEY ||
      process.env.OPENAI_API_KEY,
  );
  checks.push({
    name: "local:llamacpp",
    ok: llamacpp.ok,
    detail: llamacpp.ok
      ? `${llamacpp.models.length} model(s): ${llamacpp.models.join(", ")}`
      : `offline (${llamacppBase})`,
    optional: hasOtherProvider,
  });

  checks.push({
    name: "local:lmstudio",
    ok: lmstudio.ok,
    detail: lmstudio.ok
      ? `${lmstudio.models.length} model(s)`
      : "offline (optional)",
    optional: true,
  });

  const n8nOk = await checkN8nHealth(n8nBase);
  checks.push({
    name: "integration:n8n",
    ok: n8nOk,
    detail: n8nOk
      ? `online (${n8nBase})`
      : `offline (${n8nBase}, optional)`,
    optional: true,
  });

  const skills = listSkills();
  checks.push({
    name: "integration:skills",
    ok: skills.length > 0,
    detail: `${skills.length} SKILL.md file(s) loaded`,
    optional: true,
  });

  const localModels = [
    ...llamacpp.models.map((name) => ({ provider: "llamacpp", name })),
    ...lmstudio.models.map((name) => ({ provider: "lmstudio", name })),
  ];

  const requiredFailed = checks.some((c) => !c.ok && !c.optional);
  lastReport = {
    status: requiredFailed ? "degraded" : "healthy",
    lastRunAt: new Date().toISOString(),
    checks,
    healed,
    localModels,
  };
  return lastReport;
}

export function getDoctorReport() {
  return lastReport;
}

export function startDoctorLoop(intervalMs = 60_000) {
  runDoctor({ autoHeal: true }).catch((err) => {
    console.warn(
      "Doctor initial check error:",
      err instanceof Error ? err.message : err,
    );
  });
  const timer = setInterval(() => {
    runDoctor({ autoHeal: true }).catch((err) => {
      console.warn(
        "Doctor loop error:",
        err instanceof Error ? err.message : err,
      );
    });
  }, intervalMs);
  timer.unref();
  return timer;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (fs.existsSync(ENV_PATH)) {
    for (const line of fs.readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
      }
    }
  }
  const autoHeal = !process.argv.includes("--no-heal");
  runDoctor({ autoHeal })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exitCode = report.status === "healthy" ? 0 : 1;
    })
    .catch((err) => {
      console.error("Doctor failed:", err instanceof Error ? err.message : err);
      process.exitCode = 1;
    });
}
