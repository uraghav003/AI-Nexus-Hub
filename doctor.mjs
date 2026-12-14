import fs from "node:fs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
function normalizeBaseUrl(raw, fallback) {
  const val = (raw || fallback).trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(val) ? val : `http://${val}`;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OLLAMA_BASE = normalizeBaseUrl(
  process.env.OLLAMA_HOST,
  "http://127.0.0.1:11434",
);
const LMSTUDIO_BASE = normalizeBaseUrl(
  process.env.LMSTUDIO_HOST,
  "http://127.0.0.1:1234",
);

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

async function fetchLocalOllamaModels() {
  try {
    const res = await fetch(`${OLLAMA_BASE}/api/tags`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return { ok: false, models: [] };
    const data = await res.json();
    const models = Array.isArray(data?.models)
      ? data.models.map((m) => m.name).filter(Boolean)
      : [];
    return { ok: true, models };
  } catch {
    return { ok: false, models: [] };
  }
}

async function fetchLMStudioModels() {
  try {
    const res = await fetch(`${LMSTUDIO_BASE}/v1/models`, {
      signal: AbortSignal.timeout(1500),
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

async function tryHealOllama() {
  const candidates = [
    "ollama",
    path.join(
      process.env.LOCALAPPDATA || "",
      "Programs",
      "Ollama",
      "ollama.exe",
    ),
  ].filter(Boolean);

  for (const bin of candidates) {
    try {
      const child = spawn(bin, ["serve"], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      child.on("error", () => {});
      child.unref();

      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 500));
        const retry = await fetchLocalOllamaModels();
        if (retry.ok) return true;
      }
    } catch {
      // Try next candidate
    }
  }
  return false;
}

export async function runDoctor({ autoHeal = true } = {}) {
  const checks = [];
  const healed = [];

  for (const file of ["server.mjs", "mcp-server.mjs", "doctor.mjs"]) {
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

  let ollama = await fetchLocalOllamaModels();
  if (!ollama.ok && autoHeal) {
    const started = await tryHealOllama();
    if (started) {
      healed.push("Started Ollama daemon (ollama serve)");
      ollama = await fetchLocalOllamaModels();
    }
  }
  checks.push({
    name: "local:ollama",
    ok: ollama.ok,
    detail: ollama.ok
      ? `${ollama.models.length} model(s): ${ollama.models.join(", ")}`
      : "offline",
  });

  const lmstudio = await fetchLMStudioModels();
  checks.push({
    name: "local:lmstudio",
    ok: lmstudio.ok,
    detail: lmstudio.ok
      ? `${lmstudio.models.length} model(s)`
      : "offline (optional)",
    optional: true,
  });

  const localModels = [
    ...ollama.models.map((name) => ({ provider: "ollama", name })),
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
