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
const LLAMACPP_BASE = normalizeBaseUrl(
  process.env.LLAMACPP_HOST,
  "http://127.0.0.1:11435",
);
const LMSTUDIO_BASE = normalizeBaseUrl(
  process.env.LMSTUDIO_HOST,
  "http://127.0.0.1:1234",
);
const N8N_BASE = normalizeBaseUrl(
  process.env.N8N_BASE_URL,
  "http://127.0.0.1:5678",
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

async function checkN8nHealth() {
  try {
    const res = await fetch(`${N8N_BASE}/healthz`, {
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function runDoctorInternal({ autoHeal = true } = {}) {
  const checks = [];
  const healed = [];

  for (const file of ["server.mjs", "mcp-server.mjs", "doctor.mjs", "skills.mjs"]) {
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

  const llamacpp = await fetchOpenAICompatModels(LLAMACPP_BASE);
  checks.push({
    name: "local:llamacpp",
    ok: llamacpp.ok,
    detail: llamacpp.ok
      ? `${llamacpp.models.length} model(s): ${llamacpp.models.join(", ")}`
      : `offline (${LLAMACPP_BASE})`,
  });

  const lmstudio = await fetchOpenAICompatModels(LMSTUDIO_BASE);
  checks.push({
    name: "local:lmstudio",
    ok: lmstudio.ok,
    detail: lmstudio.ok
      ? `${lmstudio.models.length} model(s)`
      : "offline (optional)",
    optional: true,
  });

  const n8nOk = await checkN8nHealth();
  checks.push({
    name: "integration:n8n",
    ok: n8nOk,
    detail: n8nOk
      ? `online (${N8N_BASE})`
      : `offline (${N8N_BASE}, optional)`,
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
