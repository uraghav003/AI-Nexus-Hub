import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDoctorReport, runDoctor, startDoctorLoop } from "./doctor.mjs";

function normalizeBaseUrl(raw, fallback) {
  const val = (raw || fallback).trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(val) ? val : `http://${val}`;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT !== undefined ? Number(process.env.PORT) : 5000;
const HTML_PATH = path.join(__dirname, "NexusAIAgent.html");
const ENV_PATH = path.join(__dirname, ".env");
const OLLAMA_BASE = normalizeBaseUrl(process.env.OLLAMA_HOST, "http://127.0.0.1:11434");
const LMSTUDIO_BASE = normalizeBaseUrl(process.env.LMSTUDIO_HOST, "http://127.0.0.1:1234");
const MAX_BODY_BYTES = 64 * 1024;
const FETCH_TIMEOUT_MS = 30000;

if (fs.existsSync(ENV_PATH)) {
  for (const line of fs.readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  }
}

export function selectAgents(command) {
  const req = command.toLowerCase();
  const agents = ["Planner"];
  if (/research|find|compare|latest|news|search/.test(req)) agents.push("Researcher");
  if (/build|create|code|fix|implement|write/.test(req)) agents.push("Builder");
  if (/review|check|audit|test|secure/.test(req)) agents.push("Reviewer");
  return agents;
}

function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .filter(
      (m) =>
        m &&
        typeof m === "object" &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.text === "string" &&
        m.text.trim().length > 0
    )
    .slice(-10)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 4000) }));
}

async function getAvailableOllamaModels() {
  try {
    const res = await fetch(`${OLLAMA_BASE}/api/tags`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const names = Array.isArray(data?.models) ? data.models.map((m) => m.name).filter(Boolean) : [];
    const preferred = [process.env.OLLAMA_MODEL, "gemma3:4b", "llama3.2:3b-64k", "llama3.2:3b-32k", "llama3.2:3b-8k"].filter(Boolean);
    return [...new Set([...preferred.filter((m) => names.includes(m)), ...names])];
  } catch {
    return [];
  }
}

async function callOllama(prompt, agents, history = [], preferredModel = "") {
  const models = await getAvailableOllamaModels();
  if (models.length === 0) return null;

  const ordered = preferredModel && models.includes(preferredModel)
    ? [preferredModel, ...models.filter((m) => m !== preferredModel)]
    : models;

  const systemPrompt = `You are Sari, a personal AI assistant coordinating specialist agents (${agents.join(", ")}). Give a concise, helpful, grounded response.`;
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.text,
    })),
    { role: "user", content: prompt },
  ];

  for (const model of ordered) {
    try {
      const res = await fetch(`${OLLAMA_BASE}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, stream: false }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const text = data?.message?.content;
      if (text) return { reply: text, provider: `ollama:${model}` };
    } catch {
      // Try next local model in pipeline
    }
  }
  return null;
}

async function callLMStudio(prompt, agents, history = []) {
  try {
    const listRes = await fetch(`${LMSTUDIO_BASE}/v1/models`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!listRes.ok) return null;
    const listData = await listRes.json();
    const model = listData?.data?.[0]?.id;
    if (!model) return null;

    const messages = [
      {
        role: "system",
        content: `You are Sari, a personal AI assistant coordinating specialist agents (${agents.join(", ")}). Give a concise, helpful response.`,
      },
      ...history.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.text,
      })),
      { role: "user", content: prompt },
    ];

    const res = await fetch(`${LMSTUDIO_BASE}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    return text ? { reply: text, provider: `lmstudio:${model}` } : null;
  } catch {
    return null;
  }
}

async function callGemini(prompt, agents, history = [], overrideKey = "") {
  const apiKey = overrideKey || process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const systemPrompt = `You are Sari, a personal AI assistant coordinating specialist agents (${agents.join(", ")}). Give a concise, helpful, grounded response.`;
  const contents = [
    ...history.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.text }],
    })),
    { role: "user", parts: [{ text: `${systemPrompt}\n\nUser request: ${prompt}` }] },
  ];

  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({ contents }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
}

async function callOpenAI(prompt, agents, history = []) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const messages = [
    {
      role: "system",
      content: `You are Sari, a personal AI assistant coordinating specialist agents (${agents.join(", ")}). Give a concise, helpful response.`,
    },
    ...history.map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: m.text,
    })),
    { role: "user", content: prompt },
  ];

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI API error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? null;
}

function corsHeaders(req) {
  const origin = req.headers.origin;
  const allowedOrigin = process.env.CORS_ORIGIN || origin || "*";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, x-gemini-api-key, x-webhook-secret",
  };
}

function sendJson(req, res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    ...corsHeaders(req),
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) {
      const err = new Error("Payload too large");
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(raw || "{}");
  } catch {
    const err = new Error("Invalid JSON body");
    err.statusCode = 400;
    throw err;
  }
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    const pathname = new URL(req.url || "/", "http://localhost").pathname;

    if (req.method === "OPTIONS") {
      res.writeHead(204, corsHeaders(req));
      return res.end();
    }

    if (req.method === "GET" && (pathname === "/" || pathname === "/NexusAIAgent.html")) {
      try {
        const html = fs.readFileSync(HTML_PATH, "utf8");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(html);
      } catch {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("Failed to load NexusAIAgent.html");
      }
    }

    if (req.method === "GET" && pathname === "/api/health") {
      const doctor = getDoctorReport();
      return sendJson(req, res, 200, {
        ok: true,
        doctor: doctor.status,
        localModels: doctor.localModels,
        providers: {
          ollama: doctor.localModels.some((m) => m.provider === "ollama"),
          lmstudio: doctor.localModels.some((m) => m.provider === "lmstudio"),
          gemini: Boolean(process.env.GEMINI_API_KEY),
          openai: Boolean(process.env.OPENAI_API_KEY),
        },
      });
    }

    if (req.method === "GET" && pathname === "/api/models") {
      const ollamaModels = await getAvailableOllamaModels();
      return sendJson(req, res, 200, {
        local: ollamaModels.map((name) => ({ provider: "ollama", name })),
        cloud: [
          ...(process.env.GEMINI_API_KEY ? [{ provider: "gemini", name: "gemini-3.5-flash-lite" }] : []),
          ...(process.env.OPENAI_API_KEY ? [{ provider: "openai", name: "gpt-4o-mini" }] : []),
        ],
      });
    }

    if (req.method === "GET" && pathname === "/api/doctor") {
      return sendJson(req, res, 200, getDoctorReport());
    }

    if (req.method === "POST" && pathname === "/api/doctor/run") {
      const report = await runDoctor({ autoHeal: true });
      return sendJson(req, res, 200, report);
    }

    if (req.method === "POST" && pathname === "/api/chat") {
      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, { error: err.message });
      }

      try {
        const { command, history, model: preferredModel } = parsed;
        if (!command || typeof command !== "string" || !command.trim()) {
          return sendJson(req, res, 400, { error: "Missing 'command' string." });
        }

        const safeHistory = sanitizeHistory(history);
        const overrideKey = String(req.headers["x-gemini-api-key"] || "").trim();
        const agents = selectAgents(command);
        let reply = null;
        let provider = "local-fallback";
        const warnings = [];

        if (!overrideKey) {
          const ollamaResult = await callOllama(
            command,
            agents,
            safeHistory,
            typeof preferredModel === "string" ? preferredModel : ""
          );
          if (ollamaResult) {
            reply = ollamaResult.reply;
            provider = ollamaResult.provider;
          }

          if (!reply) {
            const lmResult = await callLMStudio(command, agents, safeHistory);
            if (lmResult) {
              reply = lmResult.reply;
              provider = lmResult.provider;
            }
          }
        }

        if (!reply) {
          try {
            reply = await callGemini(command, agents, safeHistory, overrideKey);
            if (reply) provider = "gemini";
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            console.warn("Gemini fallback:", msg);
            warnings.push("Gemini unavailable");
          }
        }

        if (!reply) {
          try {
            reply = await callOpenAI(command, agents, safeHistory);
            if (reply) provider = "openai";
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            console.warn("OpenAI fallback:", msg);
            warnings.push("OpenAI unavailable");
          }
        }

        if (!reply) {
          reply = `Sari backend received "${command.trim()}" (agents: ${agents.join(", ")}). Start Ollama or set GEMINI_API_KEY / OPENAI_API_KEY in .env to enable live LLM responses.`;
        }

        return sendJson(req, res, 200, {
          agents,
          reply,
          provider,
          ...(warnings.length ? { warnings } : {}),
        });
      } catch (err) {
        return sendJson(req, res, 500, {
          error: err instanceof Error ? err.message : "Server error",
        });
      }
    }

    if (req.method === "POST" && pathname === "/api/webhook") {
      const expectedSecret = process.env.WEBHOOK_SECRET;
      const providedSecret = String(req.headers["x-webhook-secret"] || "");
      if (expectedSecret && providedSecret !== expectedSecret) {
        return sendJson(req, res, 401, { error: "Invalid webhook secret" });
      }

      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, { error: err.message });
      }

      try {
        const rawCommand =
          parsed.command ?? parsed.prompt ?? parsed.text ?? parsed.message ?? "";
        const command = typeof rawCommand === "string" ? rawCommand.trim() : "";
        if (!command) {
          return sendJson(req, res, 400, {
            error: "Missing 'command', 'prompt', 'text', or 'message' string.",
          });
        }

        const event = typeof parsed.event === "string" && parsed.event ? parsed.event : "ai.request";
        const preferredModel = typeof parsed.model === "string" ? parsed.model : "";
        const safeHistory = sanitizeHistory(parsed.history);
        const agents = selectAgents(command);

        let reply = null;
        let provider = "local-fallback";

        const ollamaResult = await callOllama(command, agents, safeHistory, preferredModel);
        if (ollamaResult) {
          reply = ollamaResult.reply;
          provider = ollamaResult.provider;
        }
        if (!reply) {
          const lmResult = await callLMStudio(command, agents, safeHistory);
          if (lmResult) {
            reply = lmResult.reply;
            provider = lmResult.provider;
          }
        }
        if (!reply) {
          try {
            reply = await callGemini(command, agents, safeHistory);
            if (reply) provider = "gemini";
          } catch {}
        }
        if (!reply) {
          try {
            reply = await callOpenAI(command, agents, safeHistory);
            if (reply) provider = "openai";
          } catch {}
        }
        if (!reply) {
          reply = `Sari webhook processed "${command}" (agents: ${agents.join(", ")}).`;
        }

        const payload = {
          ok: true,
          event,
          agents,
          reply,
          provider,
          timestamp: new Date().toISOString(),
        };

        const callbackUrl =
          typeof parsed.callbackUrl === "string" && /^https?:\/\//i.test(parsed.callbackUrl)
            ? parsed.callbackUrl
            : process.env.WEBHOOK_CALLBACK_URL || "";

        let callbackDispatched = false;
        if (callbackUrl) {
          callbackDispatched = true;
          fetch(callbackUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(expectedSecret ? { "x-webhook-secret": expectedSecret } : {}),
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(10000),
          }).catch((err) => {
            console.warn("Webhook callback error:", err instanceof Error ? err.message : err);
          });
        }

        return sendJson(req, res, 200, { ...payload, callbackDispatched });
      } catch (err) {
        return sendJson(req, res, 500, {
          error: err instanceof Error ? err.message : "Webhook error",
        });
      }
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startDoctorLoop();
  const server = createAppServer();
  server.listen(PORT, () => {
    const addr = server.address();
    const actualPort = typeof addr === "object" && addr ? addr.port : PORT;
    console.log(`Sari backend running at http://localhost:${actualPort}`);
  });
}
