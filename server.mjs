import http from "node:http";
import https from "node:https";
import crypto from "node:crypto";
import dns from "node:dns";
import net from "node:net";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDoctorReport, runDoctor, startDoctorLoop } from "./doctor.mjs";
import {
  buildSkillPromptContext,
  getSkillContent,
  listSkills,
} from "./skills.mjs";
import {
  addDailyLearning,
  addRule,
  buildMemoryPromptContext,
  getMemorySummary,
  learnFromMessage,
  removeDailyLearning,
  removeRule,
} from "./memory.mjs";

function normalizeBaseUrl(raw, fallback) {
  const val = (raw || fallback).trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(val) ? val : `http://${val}`;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.join(__dirname, "NexusAIAgent.html");
const ENV_PATH = path.join(__dirname, ".env");
const PLUGINS_PATH = path.join(__dirname, "plugins.json");
const TODOS_PATH = path.join(__dirname, "todos.json");
const SIGNUP_PATH = path.join(__dirname, "public", "signup.html");

if (fs.existsSync(ENV_PATH)) {
  for (const line of fs.readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  }
}

const SIGNUP_WEBHOOK_URL = (process.env.SIGNUP_WEBHOOK_URL || "").trim();
const HOST = (process.env.HOST || "127.0.0.1").trim();
const parsedPort = Number(process.env.PORT);
const PORT =
  process.env.PORT &&
  Number.isInteger(parsedPort) &&
  parsedPort >= 0 &&
  parsedPort <= 65535
    ? parsedPort
    : 5000;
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
const N8N_WEBHOOK_URL = (process.env.N8N_WEBHOOK_URL || "").trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || "gemini-helium").trim();
const GEMINI_API_BASE = normalizeBaseUrl(
  process.env.GEMINI_API_BASE,
  "https://generativelanguage.googleapis.com",
);
const MAX_BODY_BYTES = 64 * 1024;
const FETCH_TIMEOUT_MS = 30000;
const FAST_MAX_TOKENS = 128;
const FULL_MAX_TOKENS = 1024;
const FULL_TIMEOUT_MS = 90000;

export function selectAgents(command) {
  const req = command.toLowerCase();
  const agents = ["Planner"];
  if (/research|find|compare|latest|news|search|web|deep/.test(req))
    agents.push("Researcher", "DeepSearch");
  if (/build|create|code|fix|implement|write/.test(req)) agents.push("Builder");
  if (/review|check|audit|test|secure/.test(req)) agents.push("Reviewer");
  return [...new Set(agents)];
}

export async function webDeepSearch(query) {
  const q = String(query || "").trim();
  if (!q) return { results: [], summary: "" };

  const results = [];
  try {
    const ddgRes = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (ddgRes.ok) {
      const ddg = await ddgRes.json();
      if (ddg.AbstractText) {
        results.push({
          title: ddg.Heading || q,
          snippet: ddg.AbstractText,
          url: ddg.AbstractURL || "",
          source: "DuckDuckGo",
        });
      }
      if (Array.isArray(ddg.RelatedTopics)) {
        for (const t of ddg.RelatedTopics.slice(0, 3)) {
          if (t && typeof t.Text === "string" && t.Text) {
            results.push({
              title: t.Text.split(" - ")[0].slice(0, 80),
              snippet: t.Text,
              url: t.FirstURL || "",
              source: "DuckDuckGo",
            });
          }
        }
      }
    }
  } catch {
    // Non-fatal web search error
  }

  if (results.length === 0) {
    try {
      const wikiRes = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q.replace(/\s+/g, "_"))}`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (wikiRes.ok) {
        const wiki = await wikiRes.json();
        if (wiki.extract) {
          results.push({
            title: wiki.title || q,
            snippet: wiki.extract,
            url: wiki.content_urls?.desktop?.page || "",
            source: "Wikipedia",
          });
        }
      }
    } catch {
      // Non-fatal
    }
  }

  const summary = results
    .slice(0, 4)
    .map(
      (r, i) =>
        `[${i + 1}] ${r.title}: ${r.snippet}${r.url ? ` (${r.url})` : ""}`,
    )
    .join("\n");

  return { results: results.slice(0, 4), summary };
}

function sanitizeHistory(history, maxTurns = 10) {
  if (!Array.isArray(history)) return [];
  return history
    .filter(
      (m) =>
        m &&
        typeof m === "object" &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.text === "string" &&
        m.text.trim().length > 0,
    )
    .slice(-maxTurns)
    .map((m) => ({ role: m.role, text: m.text.slice(0, 2000) }));
}

async function getAvailableOpenAICompatModels(baseUrl) {
  try {
    const res = await fetch(`${baseUrl}/v1/models`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.data)
      ? data.data.map((m) => m.id).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export async function callOpenAICompat(
  baseUrl,
  providerName,
  prompt,
  agents,
  history = [],
  preferredModel = "",
  skillContext = "",
  maxTokens = FAST_MAX_TOKENS,
) {
  try {
    const models = await getAvailableOpenAICompatModels(baseUrl);
    if (models.length === 0) return null;

    const fastBestOrder = [
      preferredModel,
      "lfm2.5-350m",
      "gemma-3-1b",
      "qwen3.5:2b",
      "qwen3-1.7b",
      "qwen2.5-1.5b",
      "llama3.2:3b",
      "llama3.2:3b-64k",
      "gemma3:4b",
      "qwen3.5:4b",
    ].filter(Boolean);

    const ordered = [
      ...new Set([
        ...fastBestOrder.filter((m) => models.includes(m)),
        ...models,
      ]),
    ];

    const systemContent = [
      `You are AI-NEXUS-HUB, a personal AI assistant coordinating specialist agents (${agents.join(", ")}). Give a concise, helpful response.`,
      skillContext ? `\nActive SKILL.md instructions:\n${skillContext}` : "",
    ].join("");

    const messages = [
      {
        role: "system",
        content: systemContent,
      },
      ...history.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.text,
      })),
      { role: "user", content: prompt },
    ];

    for (const model of ordered) {
      try {
        const res = await fetch(`${baseUrl}/v1/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: maxTokens,
            temperature: 0.3,
          }),
          signal: AbortSignal.timeout(
            maxTokens > FAST_MAX_TOKENS ? FULL_TIMEOUT_MS : FETCH_TIMEOUT_MS,
          ),
        });
        if (!res.ok) continue;
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content;
        if (text)
          return {
            reply: text,
            provider: `${providerName}:${path.basename(model)}`,
          };
      } catch {
        // Try next local model
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function callLocalModels(
  prompt,
  agents,
  history = [],
  preferredModel = "",
  skillContext = "",
  maxTokens = FAST_MAX_TOKENS,
) {
  return (
    (await callOpenAICompat(
      LLAMACPP_BASE,
      "llamacpp",
      prompt,
      agents,
      history,
      preferredModel,
      skillContext,
      maxTokens,
    )) ||
    (await callOpenAICompat(
      LMSTUDIO_BASE,
      "lmstudio",
      prompt,
      agents,
      history,
      preferredModel,
      skillContext,
      maxTokens,
    ))
  );
}

export function extractInteractionResult(data) {
  const steps = Array.isArray(data?.steps) ? data.steps : [];
  const textParts = [];
  const citations = [];
  const seenUrls = new Set();

  for (const step of steps) {
    if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
    for (const item of step.content) {
      if (item?.type !== "text") continue;
      if (typeof item.text === "string" && item.text) {
        textParts.push(item.text);
      }
      if (Array.isArray(item.annotations)) {
        for (const ann of item.annotations) {
          if (
            ann?.type === "url_citation" &&
            typeof ann.url === "string" &&
            ann.url &&
            !seenUrls.has(ann.url)
          ) {
            seenUrls.add(ann.url);
            citations.push({
              title: typeof ann.title === "string" ? ann.title : ann.url,
              url: ann.url,
              source: "Google Search",
            });
          }
        }
      }
    }
  }

  const reply =
    textParts.length > 0
      ? textParts.join("")
      : typeof data?.output_text === "string"
        ? data.output_text
        : null;

  return {
    reply,
    interactionId: typeof data?.id === "string" ? data.id : null,
    citations,
  };
}

export async function callGemini(
  prompt,
  agents,
  history = [],
  overrideKey = "",
  options = {},
) {
  const apiKey = overrideKey || process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const {
    skillContext = "",
    previousInteractionId = "",
    googleSearch = false,
    preferredModel = "",
  } = options;

  const geminiBase = normalizeBaseUrl(
    process.env.GEMINI_API_BASE,
    GEMINI_API_BASE,
  );
  const model =
    preferredModel && /^gemini-/i.test(preferredModel)
      ? preferredModel
      : (process.env.GEMINI_MODEL || GEMINI_MODEL).trim();

  const systemInstruction = [
    `You are AI-NEXUS-HUB, a personal AI assistant coordinating specialist agents (${agents.join(", ")}). Give a concise, helpful, grounded response.`,
    skillContext ? `\nActive SKILL.md instructions:\n${skillContext}` : "",
  ].join("");

  let input = prompt;
  if (!previousInteractionId && history.length > 0) {
    const transcript = history
      .map((m) => `${m.role === "assistant" ? "Assistant" : "User"}: ${m.text}`)
      .join("\n");
    input = `Conversation context:\n${transcript}\n\nUser request: ${prompt}`;
  }

  const body = {
    model,
    input,
    system_instruction: systemInstruction,
  };

  if (previousInteractionId) {
    body.previous_interaction_id = previousInteractionId;
  }

  if (googleSearch) {
    body.tools = [{ type: "google_search" }];
  }

  const res = await fetch(`${geminiBase}/v1/interactions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `Gemini Interactions API error (${res.status}): ${errText}`,
    );
  }

  const data = await res.json();
  const extracted = extractInteractionResult(data);
  if (!extracted.reply) return null;

  return {
    ...extracted,
    provider: `gemini:${model}`,
  };
}

async function callOpenAI(prompt, agents, history = [], skillContext = "") {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const messages = [
    {
      role: "system",
      content: [
        `You are AI-NEXUS-HUB, a personal AI assistant coordinating specialist agents (${agents.join(", ")}). Give a concise, helpful response.`,
        skillContext ? `\nActive SKILL.md instructions:\n${skillContext}` : "",
      ].join(""),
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

const sha256 = (value) => crypto.createHash("sha256").update(value).digest();

function secretsMatch(provided, expected) {
  return (
    Boolean(expected) &&
    crypto.timingSafeEqual(sha256(String(provided || "")), sha256(expected))
  );
}

function isLoopbackHostname(hostname) {
  return /^(localhost|127(\.\d{1,3}){3}|\[?::1\]?)$/i.test(hostname);
}

// Tunnels and reverse proxies also connect from loopback, so the peer address
// alone is not enough: the Host header must be local and unproxied too.
function isLocalRequest(req) {
  const peer = String(req.socket.remoteAddress || "").replace(/^::ffff:/i, "");
  if (!isLoopbackHostname(peer)) return false;
  if (
    req.headers["x-forwarded-for"] ||
    req.headers["cf-connecting-ip"] ||
    req.headers.forwarded
  ) {
    return false;
  }
  try {
    return isLoopbackHostname(new URL(`http://${req.headers.host}`).hostname);
  } catch {
    return false;
  }
}

function configuredOrigins() {
  return (process.env.CORS_ORIGIN || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (configuredOrigins().includes(origin)) return true;
  try {
    return (
      new URL(origin).host === String(req.headers.host || "").toLowerCase()
    );
  } catch {
    return false;
  }
}

const TOKEN_COOKIE = "nexus_token";

function readCookie(req, name) {
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      return decodeURIComponent(part.slice(i + 1).trim());
    }
  }
  return "";
}

// Remote (tunnel) API access: REMOTE_API_TOKEN via x-api-token header,
// ?token= query, or the cookie set when the page is opened with ?token=.
function hasRemoteToken(req) {
  const expected = process.env.REMOTE_API_TOKEN;
  if (!expected) return false;
  let queryToken = "";
  try {
    queryToken =
      new URL(req.url || "/", "http://localhost").searchParams.get("token") ||
      "";
  } catch {}
  return [
    req.headers["x-api-token"],
    queryToken,
    readCookie(req, TOKEN_COOKIE),
  ].some((t) => t && secretsMatch(t, expected));
}

// Returns null when the API request may proceed, else { status, error }.
function checkApiAccess(req, pathname) {
  if (!isAllowedOrigin(req)) {
    return { status: 403, error: "Cross-site request blocked." };
  }
  if (
    pathname === "/api/signup" ||
    isLocalRequest(req) ||
    hasRemoteToken(req)
  ) {
    return null;
  }
  if (
    pathname === "/api/webhook" &&
    secretsMatch(req.headers["x-webhook-secret"], process.env.WEBHOOK_SECRET)
  ) {
    return null;
  }
  return {
    status: 403,
    error: "This app only works on the computer it runs on.",
  };
}

// Separate lists: a shared one matches every IPv4 address against ::ffff:0:0/96.
const PRIVATE_IPV4 = new net.BlockList();
const PRIVATE_IPV6 = new net.BlockList();
for (const [range, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
]) {
  PRIVATE_IPV4.addSubnet(range, prefix, "ipv4");
}
for (const [range, prefix] of [
  ["::", 96],
  ["::ffff:0:0", 96],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
]) {
  PRIVATE_IPV6.addSubnet(range, prefix, "ipv6");
}

function isPrivateAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return PRIVATE_IPV4.check(address, "ipv4");
  return family === 6 && PRIVATE_IPV6.check(address, "ipv6");
}

function hostKey(url) {
  const host = isLoopbackHostname(url.hostname) ? "127.0.0.1" : url.hostname;
  return `${host}:${url.port || (url.protocol === "https:" ? 443 : 80)}`;
}

function isAllowlistedTarget(url) {
  const allowed = [
    N8N_BASE,
    ...(process.env.PRIVATE_URL_ALLOWLIST || "").split(","),
  ];
  return allowed.some((entry) => {
    if (!entry.trim()) return false;
    try {
      return hostKey(new URL(normalizeBaseUrl(entry, ""))) === hostKey(url);
    } catch {
      return false;
    }
  });
}

export function isBlockedTarget(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (isAllowlistedTarget(url)) return false;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    return isLoopbackHostname(host) || isPrivateAddress(host);
  } catch {
    return true;
  }
}

// POST to a user-supplied URL. DNS answers are checked at connect time and
// redirects are not followed, so a public name cannot lead to a private host.
export function postToUserUrl(rawUrl, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    if (isBlockedTarget(rawUrl)) {
      return reject(new Error("Private or internal address blocked"));
    }
    const url = new URL(rawUrl);
    const trusted = isAllowlistedTarget(url);
    const body = JSON.stringify(payload);
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
        signal: AbortSignal.timeout(timeoutMs),
        lookup(hostname, options, callback) {
          dns.lookup(hostname, options, (err, address, family) => {
            if (err) return callback(err);
            const found = Array.isArray(address) ? address : [{ address }];
            if (!trusted && found.some((a) => isPrivateAddress(a.address))) {
              return callback(new Error("Private or internal address blocked"));
            }
            callback(null, address, family);
          });
        },
      },
      (response) => {
        response.resume();
        resolve(response.statusCode);
      },
    );
    request.on("error", reject);
    request.end(body);
  });
}

function corsHeaders(req) {
  const origin = req.headers.origin || "";
  return {
    ...(origin && isAllowedOrigin(req)
      ? { "Access-Control-Allow-Origin": origin }
      : {}),
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, x-gemini-api-key, x-webhook-secret",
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

function loadPlugins() {
  try {
    if (!fs.existsSync(PLUGINS_PATH)) return [];
    const data = JSON.parse(fs.readFileSync(PLUGINS_PATH, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function savePlugins(plugins) {
  fs.writeFileSync(PLUGINS_PATH, JSON.stringify(plugins, null, 2), "utf8");
}

// Updates tasks saved before the sari-hub skill was renamed, in place.
// Returns true when something changed.
export function migrateTodoSkills(todos) {
  let changed = false;
  for (const todo of todos) {
    if (!Array.isArray(todo?.skills) || !todo.skills.includes("sari-hub")) {
      continue;
    }
    todo.skills = [
      ...new Set(
        todo.skills.map((s) => (s === "sari-hub" ? "ai-nexus-hub" : s)),
      ),
    ];
    if (typeof todo.title === "string") {
      todo.title = todo.title.replace(/#sari-hub(?![\w-])/g, "#ai-nexus-hub");
    }
    changed = true;
  }
  return changed;
}

function loadTodos() {
  let todos;
  try {
    if (!fs.existsSync(TODOS_PATH)) return [];
    todos = JSON.parse(fs.readFileSync(TODOS_PATH, "utf8"));
  } catch {
    return [];
  }
  if (!Array.isArray(todos)) return [];
  if (migrateTodoSkills(todos)) {
    try {
      saveTodos(todos);
    } catch {
      // Still serve the migrated tasks; the next load retries the write.
    }
  }
  return todos;
}

function saveTodos(todos) {
  fs.writeFileSync(TODOS_PATH, JSON.stringify(todos, null, 2), "utf8");
}

export function isSelfLoopUrl(rawUrl, port = PORT) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const isLocalHost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]";
    const targetPort = Number(
      parsed.port || (parsed.protocol === "https:" ? 443 : 80),
    );
    const isSamePort = targetPort === Number(port);
    if (!isLocalHost || !isSamePort) return false;
    const normalizedPath = parsed.pathname.replace(/\/+$/, "") || "/";
    return (
      normalizedPath === "/" ||
      normalizedPath === "/api/chat" ||
      normalizedPath === "/api/webhook" ||
      normalizedPath === "/api/n8n/trigger"
    );
  } catch {
    return false;
  }
}

function dispatchPlugins(eventPayload) {
  const plugins = loadPlugins().filter(
    (p) =>
      p &&
      p.enabled &&
      /^https?:\/\//i.test(p.url) &&
      !isSelfLoopUrl(p.url) &&
      !isBlockedTarget(p.url),
  );
  for (const plugin of plugins) {
    postToUserUrl(
      plugin.url,
      { plugin: plugin.name, ...eventPayload },
      8000,
    ).catch((err) => {
      console.warn(
        `Plugin webhook "${plugin.name}" failed:`,
        err instanceof Error ? err.message : err,
      );
    });
  }
  return plugins.length;
}

// A short reason for the user. The provider's own error text stays in the log.
export function cloudFailureReason(name, err) {
  const message = err instanceof Error ? err.message : String(err);
  const status = Number(message.match(/API error \((\d{3})\)/)?.[1]);
  if (
    status === 401 ||
    status === 403 ||
    (status === 400 && /api.?key/i.test(message))
  ) {
    return `${name} rejected the API key (${status})`;
  }
  if (status === 429) return `${name} usage limit reached (429)`;
  if (status === 404) return `${name} does not have this model (404)`;
  if (status) return `${name} returned an error (${status})`;
  if (err?.name === "TimeoutError") return `${name} did not answer in time`;
  return `${name} could not be reached`;
}

async function runAiPipeline({
  command,
  agents,
  history = [],
  preferredModel = "",
  overrideKey = "",
  skillContext = "",
  previousInteractionId = "",
  googleSearch = false,
  maxTokens = FAST_MAX_TOKENS,
}) {
  let reply = null;
  let provider = "local-fallback";
  let interactionId = null;
  let citations = [];
  const warnings = [];

  const wantsGeminiModel = /^gemini-/i.test(preferredModel);
  const geminiFirst =
    Boolean(overrideKey || previousInteractionId) || wantsGeminiModel;
  const tryLocal = async () => {
    const localResult = await callLocalModels(
      command,
      agents,
      history,
      wantsGeminiModel ? "" : preferredModel,
      skillContext,
      maxTokens,
    );
    if (localResult) {
      reply = localResult.reply;
      provider = localResult.provider;
    }
  };
  if (!geminiFirst) await tryLocal();

  if (!reply) {
    try {
      const geminiResult = await callGemini(
        command,
        agents,
        history,
        overrideKey,
        {
          skillContext,
          previousInteractionId,
          googleSearch,
          preferredModel,
        },
      );
      if (geminiResult) {
        reply = geminiResult.reply;
        provider = geminiResult.provider;
        interactionId = geminiResult.interactionId;
        citations = geminiResult.citations;
      } else if (overrideKey || process.env.GEMINI_API_KEY) {
        warnings.push("Gemini sent an empty answer");
      } else if (wantsGeminiModel) {
        warnings.push("Gemini has no API key");
      }
    } catch (e) {
      console.warn("Gemini fallback:", e instanceof Error ? e.message : e);
      warnings.push(cloudFailureReason("Gemini", e));
    }
  }

  if (!reply && geminiFirst) await tryLocal();

  if (!reply) {
    try {
      reply = await callOpenAI(command, agents, history, skillContext);
      if (reply) provider = "openai";
    } catch (e) {
      console.warn("OpenAI fallback:", e instanceof Error ? e.message : e);
      warnings.push(cloudFailureReason("OpenAI", e));
    }
  }

  if (!reply) {
    reply = warnings.length
      ? `No AI model answered. ${warnings.join(". ")}. No local model answered either.`
      : `AI-NEXUS-HUB backend received "${command.trim()}" (agents: ${agents.join(", ")}). Start llama.cpp on port 11435 or set GEMINI_API_KEY / OPENAI_API_KEY in .env to enable live LLM responses.`;
  }

  return { reply, provider, warnings, interactionId, citations };
}

export const AVAILABLE_SKILLS = [
  "Planner",
  "Researcher",
  "Builder",
  "Reviewer",
  "Web DeepSearch",
];

function normalizeSystemCommand(msg) {
  return String(msg || "")
    .trim()
    .toLowerCase()
    .replace(/^\[cmd\]\s*/, "");
}

function isSkillLoaded(skill) {
  return AVAILABLE_SKILLS.includes(skill);
}

export function handleSystemCommand(raw, activeSkills = ["Planner"]) {
  const cmd = normalizeSystemCommand(raw);
  const current =
    Array.isArray(activeSkills) && activeSkills.length > 0
      ? activeSkills.map((s) => (s === "DeepSearch" ? "Web DeepSearch" : s))
      : ["Planner"];

  if (cmd === "connect max plugins" || cmd === "max plugins") {
    const missing = AVAILABLE_SKILLS.filter((s) => !isSkillLoaded(s));
    if (missing.length === AVAILABLE_SKILLS.length) {
      return {
        reply: `[ERROR] No skills available.\nMissing: ${missing.join(", ")}\nAction: Check plugin registry / reload Socket Hub.`,
        activeSkills: [],
        skillMode: "auto",
      };
    }
    if (missing.length > 0) {
      const connected = AVAILABLE_SKILLS.filter((s) => isSkillLoaded(s));
      return {
        reply: `[PARTIAL] Max plugins requested\nConnected: ${connected.join(" | ")}\nMissing: ${missing.join(" | ")}\nSkill: Auto\nWarning: Some skills unavailable.`,
        activeSkills: connected,
        skillMode: "auto",
      };
    }
    return {
      reply: `[STATUS] Max plugins connected\nActive: ${AVAILABLE_SKILLS.join(" | ")}\nSkill: Auto\nReady.`,
      activeSkills: [...AVAILABLE_SKILLS],
      skillMode: "auto",
    };
  }

  if (cmd === "plugins" || cmd === "list plugins") {
    const missing = AVAILABLE_SKILLS.filter((s) => !current.includes(s));
    return {
      reply: `[STATUS] Plugins\nActive: ${current.join(" | ") || "none"}\nMissing: ${missing.join(" | ") || "none"}`,
      activeSkills: current,
      skillMode: "auto",
    };
  }

  if (cmd === "clear") {
    return {
      reply: "[STATUS] Plugins reset → Planner only",
      activeSkills: ["Planner"],
      skillMode: "auto",
    };
  }

  const ruleCmd = String(raw || "")
    .trim()
    .match(/^#rule\s+(.+)$/i);
  if (ruleCmd) {
    const res = addRule(ruleCmd[1], "command");
    return {
      reply: res?.created
        ? `[RULE SAVED] Permanent rule added:\n• ${res.entry.text}`
        : `[RULE EXISTS] Already remembered:\n• ${ruleCmd[1].trim()}`,
      activeSkills: current,
      skillMode: "auto",
    };
  }

  const remCmd = String(raw || "")
    .trim()
    .match(/^#remember\s+(.+)$/i);
  if (remCmd) {
    const res = addDailyLearning(remCmd[1]);
    return {
      reply: res?.created
        ? `[LEARNED] Saved for ${res.entry.date}:\n• ${res.entry.text}`
        : `[LEARNED] Already saved today:\n• ${remCmd[1].trim()}`,
      activeSkills: current,
      skillMode: "auto",
    };
  }

  if (cmd === "#memory" || cmd === "memory" || cmd === "rules") {
    const mem = getMemorySummary();
    const ruleLines = mem.rules.length
      ? mem.rules.map((r, i) => `${i + 1}. ${r.text}`).join("\n")
      : "(none yet — use #rule <text>)";
    const lrnLines = mem.recentLearnings.length
      ? mem.recentLearnings
          .slice(0, 5)
          .map((l) => `• [${l.date}] ${l.text}`)
          .join("\n")
      : "(none yet — use #remember <text>)";
    return {
      reply: `[MEMORY] Rules (${mem.rules.length}):\n${ruleLines}\n\nDaily Learnings (${mem.todayCount} today / ${mem.totalLearnings} total):\n${lrnLines}`,
      activeSkills: current,
      skillMode: "auto",
    };
  }

  return null;
}

export function createAppServer() {
  const handler = async (req, res) => {
    let pathname;
    try {
      pathname = new URL(req.url || "/", "http://localhost").pathname;
    } catch {
      return sendJson(req, res, 400, { error: "Invalid request URL." });
    }

    if (req.method === "OPTIONS") {
      res.writeHead(204, corsHeaders(req));
      return res.end();
    }

    if (pathname.startsWith("/api/")) {
      const denied = checkApiAccess(req, pathname);
      if (denied) {
        return sendJson(req, res, denied.status, { error: denied.error });
      }
    }

    if (
      req.method === "GET" &&
      (pathname === "/" || pathname === "/NexusAIAgent.html")
    ) {
      try {
        const html = fs.readFileSync(HTML_PATH, "utf8");
        const headers = { "Content-Type": "text/html; charset=utf-8" };
        if (!isLocalRequest(req) && hasRemoteToken(req)) {
          headers["Set-Cookie"] =
            `${TOKEN_COOKIE}=${encodeURIComponent(process.env.REMOTE_API_TOKEN)}; ` +
            "Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000";
        }
        res.writeHead(200, headers);
        return res.end(html);
      } catch {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("Failed to load NexusAIAgent.html");
      }
    }

    if (
      req.method === "GET" &&
      (pathname === "/signup" || pathname === "/signup.html")
    ) {
      try {
        const html = fs.readFileSync(SIGNUP_PATH, "utf8");
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return res.end(html);
      } catch {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("Failed to load signup page");
      }
    }

    if (req.method === "POST" && pathname === "/api/signup") {
      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, {
          error: err.message,
        });
      }
      const clean = (v, n) =>
        typeof v === "string" ? v.trim().slice(0, n) : "";
      const data = {
        name: clean(parsed.name, 120),
        email: clean(parsed.email, 254),
        mobile: clean(parsed.mobile, 20),
        workspace: clean(parsed.workspace, 160),
        role: clean(parsed.role, 40),
        use_case: clean(parsed.use_case, 40),
        consent: parsed.consent === true || parsed.consent === "on",
      };
      if (
        !data.name ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) ||
        !/^[+0-9][0-9\s-]{7,18}$/.test(data.mobile) ||
        !data.workspace ||
        !data.consent
      ) {
        return sendJson(req, res, 400, {
          error:
            "Valid name, email, mobile, workspace and consent are required.",
        });
      }
      if (!SIGNUP_WEBHOOK_URL || !/^https?:\/\//i.test(SIGNUP_WEBHOOK_URL)) {
        return sendJson(req, res, 503, {
          error: "Sign-up is not configured yet.",
        });
      }
      try {
        const r = await fetch(SIGNUP_WEBHOOK_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event: "signup.request",
            ...data,
            timestamp: new Date().toISOString(),
          }),
          signal: AbortSignal.timeout(10000),
        });
        return sendJson(req, res, r.ok ? 202 : 502, { ok: r.ok });
      } catch {
        return sendJson(req, res, 502, {
          ok: false,
          error: "Sign-up service unavailable.",
        });
      }
    }

    if (req.method === "GET" && pathname === "/api/health") {
      const doctor = getDoctorReport();
      return sendJson(req, res, 200, {
        ok: true,
        doctor: doctor.status,
        localModels: doctor.localModels,
        providers: {
          llamacpp: doctor.localModels.some((m) => m.provider === "llamacpp"),
          lmstudio: doctor.localModels.some((m) => m.provider === "lmstudio"),
          n8n: (doctor.checks || []).some(
            (c) => c.name === "integration:n8n" && c.ok,
          ),
          gemini: Boolean(process.env.GEMINI_API_KEY),
          openai: Boolean(process.env.OPENAI_API_KEY),
        },
        skillsCount: listSkills().length,
        memoryRulesCount: getMemorySummary().rules.length,
      });
    }

    if (req.method === "GET" && pathname === "/api/memory") {
      return sendJson(req, res, 200, getMemorySummary());
    }

    if (req.method === "POST" && pathname === "/api/memory") {
      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, {
          error: err.message,
        });
      }
      const text = typeof parsed.text === "string" ? parsed.text.trim() : "";
      if (!text) {
        return sendJson(req, res, 400, { error: "Missing 'text' string." });
      }
      const type = parsed.type === "learning" ? "learning" : "rule";
      const result =
        type === "learning" ? addDailyLearning(text) : addRule(text, "ui");
      return sendJson(req, res, result?.created ? 201 : 200, {
        ok: true,
        type,
        entry: result?.entry ?? null,
        created: Boolean(result?.created),
        memory: getMemorySummary(),
      });
    }

    if (req.method === "DELETE" && pathname === "/api/memory") {
      const reqUrl = new URL(req.url || "/", "http://localhost");
      const id = reqUrl.searchParams.get("id") || "";
      const type = reqUrl.searchParams.get("type") || "rule";
      if (!id) {
        return sendJson(req, res, 400, { error: "Missing 'id' parameter." });
      }
      const resDel =
        type === "learning" ? removeDailyLearning(id) : removeRule(id);
      return sendJson(req, res, 200, {
        ok: resDel.removed,
        memory: getMemorySummary(),
      });
    }

    if (req.method === "GET" && pathname === "/api/skills") {
      const reqUrl = new URL(req.url || "/", "http://localhost");
      const name = (reqUrl.searchParams.get("name") || "").trim();
      const refresh = reqUrl.searchParams.get("refresh") === "1";
      if (name) {
        const skill = getSkillContent(name);
        if (!skill) {
          return sendJson(req, res, 404, {
            error: `Skill "${name}" not found`,
          });
        }
        const { path: _path, ...publicSkill } = skill;
        return sendJson(req, res, 200, { skill: publicSkill });
      }
      const skills = listSkills({ force: refresh });
      return sendJson(req, res, 200, {
        count: skills.length,
        refreshed: refresh,
        skills: skills.map(({ path: _path, ...rest }) => rest),
      });
    }

    if (req.method === "GET" && pathname === "/api/n8n/status") {
      let online = false;
      try {
        const n8nRes = await fetch(`${N8N_BASE}/healthz`, {
          signal: AbortSignal.timeout(2000),
        });
        online = n8nRes.ok;
      } catch {
        online = false;
      }
      return sendJson(req, res, 200, {
        ok: online,
        baseUrl: N8N_BASE,
        webhookConfigured: Boolean(N8N_WEBHOOK_URL),
        status: online ? "online" : "offline",
      });
    }

    if (req.method === "POST" && pathname === "/api/n8n/trigger") {
      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, {
          error: err.message,
        });
      }
      const webhookPath =
        typeof parsed.webhookPath === "string"
          ? parsed.webhookPath.trim().replace(/^\/+/, "")
          : "";
      if (webhookPath && /(^|\/)\.\.(\/|$)|[?#\\]/.test(webhookPath)) {
        return sendJson(req, res, 400, { error: "Invalid 'webhookPath'." });
      }
      const targetUrl = webhookPath
        ? `${N8N_BASE}/webhook/${webhookPath.split("/").map(encodeURIComponent).join("/")}`
        : N8N_WEBHOOK_URL;
      if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
        return sendJson(req, res, 400, {
          error:
            "Provide 'webhookPath' or set N8N_WEBHOOK_URL in .env to trigger n8n.",
        });
      }
      try {
        const n8nRes = await fetch(targetUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event: parsed.event || "nexus.trigger",
            command: parsed.command || "",
            data: parsed.data ?? null,
            timestamp: new Date().toISOString(),
          }),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        const text = await n8nRes.text();
        let responseBody = text;
        try {
          responseBody = JSON.parse(text);
        } catch {
          // Keep raw text response
        }
        return sendJson(req, res, n8nRes.ok ? 200 : 502, {
          ok: n8nRes.ok,
          status: n8nRes.status,
          url: targetUrl,
          response: responseBody,
        });
      } catch (err) {
        return sendJson(req, res, 502, {
          ok: false,
          url: targetUrl,
          error: err instanceof Error ? err.message : "Failed to reach n8n",
        });
      }
    }

    if (req.method === "GET" && pathname === "/api/models") {
      const llamacppModels =
        await getAvailableOpenAICompatModels(LLAMACPP_BASE);
      const doctorModels = getDoctorReport().localModels || [];
      const extraLocal = doctorModels.filter(
        (m) => m.provider === "lmstudio" && m.name,
      );
      return sendJson(req, res, 200, {
        local: [
          ...llamacppModels.map((name) => ({ provider: "llamacpp", name })),
          ...extraLocal,
        ],
        cloud: [
          ...(process.env.GEMINI_API_KEY
            ? [
                { provider: "gemini", name: "gemini-helium" },
                { provider: "gemini", name: "gemini-3.5-flash-lite" },
              ]
            : []),
          ...(process.env.OPENAI_API_KEY
            ? [{ provider: "openai", name: "gpt-4o-mini" }]
            : []),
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

    if (req.method === "POST" && pathname === "/api/search") {
      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, {
          error: err.message,
        });
      }
      const query = typeof parsed.query === "string" ? parsed.query.trim() : "";
      if (!query) {
        return sendJson(req, res, 400, { error: "Missing 'query' string." });
      }
      const search = await webDeepSearch(query);
      return sendJson(req, res, 200, { ok: true, query, ...search });
    }

    if (req.method === "GET" && pathname === "/api/plugins") {
      return sendJson(req, res, 200, { plugins: loadPlugins() });
    }

    if (req.method === "POST" && pathname === "/api/plugins") {
      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, {
          error: err.message,
        });
      }
      const name = typeof parsed.name === "string" ? parsed.name.trim() : "";
      const url = typeof parsed.url === "string" ? parsed.url.trim() : "";
      if (!name || !/^https?:\/\//i.test(url)) {
        return sendJson(req, res, 400, {
          error: "Valid 'name' and http(s) 'url' are required.",
        });
      }
      if (isBlockedTarget(url)) {
        return sendJson(req, res, 400, {
          error:
            "Internal addresses are blocked. Add host:port to PRIVATE_URL_ALLOWLIST to allow one.",
        });
      }
      const plugins = loadPlugins();
      const plugin = {
        id: `plg-${Date.now().toString(36)}`,
        name,
        url,
        enabled: parsed.enabled !== false,
      };
      plugins.push(plugin);
      savePlugins(plugins);
      return sendJson(req, res, 201, { plugin, plugins });
    }

    if (req.method === "DELETE" && pathname === "/api/plugins") {
      const id =
        new URL(req.url || "/", "http://localhost").searchParams.get("id") ||
        "";
      const plugins = loadPlugins().filter((p) => p.id !== id);
      savePlugins(plugins);
      return sendJson(req, res, 200, { plugins });
    }

    if (req.method === "GET" && pathname === "/api/todos") {
      return sendJson(req, res, 200, { todos: loadTodos() });
    }

    if (req.method === "POST" && pathname === "/api/todos") {
      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, {
          error: err.message,
        });
      }
      const title = typeof parsed.title === "string" ? parsed.title.trim() : "";
      if (!title) {
        return sendJson(req, res, 400, { error: "Missing 'title' string." });
      }
      const todos = loadTodos();
      const skills = Array.isArray(parsed.skills)
        ? [
            ...new Set(
              parsed.skills
                .filter((s) => typeof s === "string" && s.trim())
                .map((s) => s.trim().slice(0, 60)),
            ),
          ].slice(0, 8)
        : [];
      const todo = {
        id: `todo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        done: Boolean(parsed.done),
        ...(skills.length ? { skills } : {}),
        createdAt: new Date().toISOString(),
      };
      todos.push(todo);
      saveTodos(todos);
      return sendJson(req, res, 201, { todo, todos });
    }

    if (req.method === "PATCH" && pathname === "/api/todos") {
      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, {
          error: err.message,
        });
      }
      const id = typeof parsed.id === "string" ? parsed.id : "";
      const todos = loadTodos();
      const target = todos.find((t) => t.id === id);
      if (!target) {
        return sendJson(req, res, 404, { error: "Todo not found." });
      }
      if (typeof parsed.done === "boolean") target.done = parsed.done;
      if (typeof parsed.title === "string" && parsed.title.trim()) {
        target.title = parsed.title.trim();
      }
      saveTodos(todos);
      return sendJson(req, res, 200, { todo: target, todos });
    }

    if (req.method === "DELETE" && pathname === "/api/todos") {
      const id =
        new URL(req.url || "/", "http://localhost").searchParams.get("id") ||
        "";
      const todos = loadTodos().filter((t) => t.id !== id);
      saveTodos(todos);
      return sendJson(req, res, 200, { todos });
    }

    if (req.method === "POST" && pathname === "/api/chat") {
      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, {
          error: err.message,
        });
      }

      try {
        const { command, history, model: preferredModel, skills } = parsed;
        if (!command || typeof command !== "string" || !command.trim()) {
          return sendJson(req, res, 400, {
            error: "Missing 'command' string.",
          });
        }

        const fastMode = parsed.fastMode !== false;
        const safeHistory = sanitizeHistory(history, fastMode ? 1 : 10);
        const overrideKey = String(
          req.headers["x-gemini-api-key"] || "",
        ).trim();
        const explicitSkills = Array.isArray(skills)
          ? skills.filter((s) => typeof s === "string" && s.trim())
          : [];

        // === SYSTEM COMMAND ROUTER (run BEFORE LLM) ===
        const systemResult = handleSystemCommand(command, explicitSkills);
        if (systemResult) {
          return sendJson(req, res, 200, {
            systemCommand: true,
            agents: systemResult.activeSkills,
            skillMode: systemResult.skillMode,
            modelMode: "system",
            webContext: [],
            reply: systemResult.reply,
            provider: "system-router",
            pluginsTriggered: 0,
          });
        }
        const agents =
          explicitSkills.length > 0 ? explicitSkills : selectAgents(command);
        const useDeepSearch =
          Boolean(parsed.deepSearch) ||
          agents.includes("DeepSearch") ||
          agents.includes("Researcher");

        let webContext = [];
        let effectiveCommand = command;
        if (useDeepSearch) {
          const search = await webDeepSearch(command);
          webContext = search.results;
          if (search.summary) {
            effectiveCommand = `${command}\n\n[Live Web DeepSearch Context]\n${search.summary}`;
          }
        }

        const learned = learnFromMessage(command);
        const memoryContext = buildMemoryPromptContext();
        const skillContext = [
          fastMode
            ? "Token-Saving Fast Mode: Be ultra-concise, direct, and avoid filler."
            : "",
          memoryContext,
          buildSkillPromptContext(explicitSkills),
        ]
          .filter(Boolean)
          .join("\n");
        const { reply, provider, warnings, interactionId, citations } =
          await runAiPipeline({
            command: effectiveCommand,
            agents,
            history: safeHistory,
            preferredModel:
              typeof preferredModel === "string" ? preferredModel : "",
            overrideKey,
            skillContext,
            maxTokens: fastMode ? FAST_MAX_TOKENS : FULL_MAX_TOKENS,
            previousInteractionId:
              typeof parsed.previousInteractionId === "string"
                ? parsed.previousInteractionId.trim()
                : "",
            googleSearch:
              parsed.googleSearch !== undefined
                ? Boolean(parsed.googleSearch)
                : useDeepSearch,
          });

        const n8nPayload = {
          event: "nexus.chat",
          command: command.trim(),
          agents,
          reply,
          provider,
          timestamp: new Date().toISOString(),
        };
        const pluginsTriggered = dispatchPlugins(n8nPayload);
        if (N8N_WEBHOOK_URL && /^https?:\/\//i.test(N8N_WEBHOOK_URL)) {
          fetch(N8N_WEBHOOK_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(n8nPayload),
            signal: AbortSignal.timeout(8000),
          }).catch(() => {});
        }

        return sendJson(req, res, 200, {
          agents,
          skillMode: explicitSkills.length > 0 ? "developer" : "auto",
          modelMode:
            typeof preferredModel === "string" && preferredModel
              ? "developer"
              : "auto",
          webContext,
          reply,
          provider,
          pluginsTriggered,
          ...(interactionId ? { interactionId } : {}),
          ...(citations.length ? { citations } : {}),
          ...(learned.rulesAdded.length || learned.learningsAdded.length
            ? { learned }
            : {}),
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
      if (expectedSecret && !secretsMatch(providedSecret, expectedSecret)) {
        return sendJson(req, res, 401, { error: "Invalid webhook secret" });
      }

      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (err) {
        return sendJson(req, res, err.statusCode || 400, {
          error: err.message,
        });
      }

      try {
        const rawCommand =
          parsed.command ??
          parsed.prompt ??
          parsed.text ??
          parsed.message ??
          "";
        const command = typeof rawCommand === "string" ? rawCommand.trim() : "";
        if (!command) {
          return sendJson(req, res, 400, {
            error: "Missing 'command', 'prompt', 'text', or 'message' string.",
          });
        }

        const event =
          typeof parsed.event === "string" && parsed.event
            ? parsed.event
            : "ai.request";
        const preferredModel =
          typeof parsed.model === "string" ? parsed.model : "";
        const safeHistory = sanitizeHistory(parsed.history);
        const agents = selectAgents(command);
        const { reply, provider } = await runAiPipeline({
          command,
          agents,
          history: safeHistory,
          preferredModel,
          maxTokens:
            parsed.fastMode === false ? FULL_MAX_TOKENS : FAST_MAX_TOKENS,
        });

        const payload = {
          ok: true,
          event,
          agents,
          reply,
          provider,
          timestamp: new Date().toISOString(),
        };

        const userCallback =
          typeof parsed.callbackUrl === "string" &&
          /^https?:\/\//i.test(parsed.callbackUrl);
        const callbackUrl = userCallback
          ? parsed.callbackUrl
          : process.env.WEBHOOK_CALLBACK_URL || "";

        let callbackDispatched = false;
        if (callbackUrl && !(userCallback && isBlockedTarget(callbackUrl))) {
          callbackDispatched = true;
          const dispatch = userCallback
            ? postToUserUrl(callbackUrl, payload, 10000)
            : fetch(callbackUrl, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  ...(expectedSecret
                    ? { "x-webhook-secret": expectedSecret }
                    : {}),
                },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(10000),
              });
          dispatch.catch((err) => {
            console.warn(
              "Webhook callback error:",
              err instanceof Error ? err.message : err,
            );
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
  };

  return http.createServer((req, res) => {
    handler(req, res).catch((err) => {
      console.error(
        "Request failed:",
        err instanceof Error ? err.message : err,
      );
      if (res.headersSent) return res.destroy();
      sendJson(req, res, 500, { error: "Server error" });
    });
  });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  startDoctorLoop();
  const server = createAppServer();
  server.listen(PORT, HOST, () => {
    const addr = server.address();
    const actualPort = typeof addr === "object" && addr ? addr.port : PORT;
    console.log(
      `AI-NEXUS-HUB backend running at http://localhost:${actualPort}`,
    );
  });
}
