const API_BASE = process.env.NEXUS_API_BASE || "http://127.0.0.1:5000";
const FETCH_TIMEOUT_MS = 15000;
// Chat may wait on web search plus several model attempts.
const CHAT_TIMEOUT_MS = 180000;
// Size limits keep one oversized message or response from exhausting memory or the client context.
const MAX_MESSAGE_BYTES = 1024 * 1024;
const MAX_UPSTREAM_BYTES = 5 * 1024 * 1024;
const MAX_RESULT_CHARS = 200000;

const TOOLS = [
  {
    name: "nexus_health",
    description:
      "Check AI-NEXUS-HUB backend health, doctor status, and configured AI providers.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "nexus_models",
    description:
      "List available local (llama.cpp on 11435/LM Studio) and cloud models in the AI-NEXUS-HUB pipeline.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "nexus_doctor",
    description:
      "Run the AI-NEXUS-HUB developer Doctor diagnostic and auto-heal check.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "nexus_chat",
    description:
      "Send a command or prompt to the AI-NEXUS-HUB AI assistant backend.",
    inputSchema: {
      type: "object",
      properties: {
        command: {
          type: "string",
          description: "The command or question for AI-NEXUS-HUB.",
        },
        model: {
          type: "string",
          description:
            "Optional preferred model name (e.g. gemma3:4b or gemini-helium).",
        },
        previousInteractionId: {
          type: "string",
          description:
            "Optional Gemini Interactions API id for stateful multi-turn context.",
        },
        googleSearch: {
          type: "boolean",
          description:
            "Optional toggle to enable Gemini Google Search grounding.",
        },
        history: {
          type: "array",
          description: "Optional prior conversation turns.",
          items: {
            type: "object",
            properties: {
              role: { type: "string", enum: ["user", "assistant"] },
              text: { type: "string" },
            },
            required: ["role", "text"],
          },
        },
      },
      required: ["command"],
      additionalProperties: false,
    },
  },
];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

async function readJsonBounded(res) {
  const parts = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_UPSTREAM_BYTES) {
      await reader.cancel();
      throw new Error(`Upstream response exceeds ${MAX_UPSTREAM_BYTES} bytes`);
    }
    parts.push(value);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

async function sendToolResponse(id, res) {
  const data = await readJsonBounded(res);
  let text = JSON.stringify(data, null, 2);
  if (text.length > MAX_RESULT_CHARS) {
    let cut = MAX_RESULT_CHARS;
    const last = text.charCodeAt(cut - 1);
    if (last >= 0xd800 && last <= 0xdbff) cut -= 1;
    text = `${text.slice(0, cut)}\n...[truncated ${text.length - cut} chars]`;
  }
  return send({
    jsonrpc: "2.0",
    id,
    result: {
      ...(res.ok ? {} : { isError: true }),
      content: [{ type: "text", text }],
    },
  });
}

async function handleRequest(req) {
  const { id, method, params } = req;

  if (method === "initialize") {
    return send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "ai-nexus-hub", version: "1.0.0" },
      },
    });
  }

  if (method === "notifications/initialized") {
    return;
  }

  if (method === "ping") {
    return send({ jsonrpc: "2.0", id, result: {} });
  }

  if (method === "tools/list") {
    return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  }

  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments || {};

    try {
      if (name === "nexus_health") {
        const res = await fetch(`${API_BASE}/api/health`, {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        return sendToolResponse(id, res);
      }

      if (name === "nexus_models") {
        const res = await fetch(`${API_BASE}/api/models`, {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        return sendToolResponse(id, res);
      }

      if (name === "nexus_doctor") {
        const res = await fetch(`${API_BASE}/api/doctor/run`, {
          method: "POST",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        return sendToolResponse(id, res);
      }

      if (name === "nexus_chat") {
        const res = await fetch(`${API_BASE}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            command: String(args.command || ""),
            ...(typeof args.model === "string" ? { model: args.model } : {}),
            ...(typeof args.previousInteractionId === "string"
              ? { previousInteractionId: args.previousInteractionId }
              : {}),
            ...(typeof args.googleSearch === "boolean"
              ? { googleSearch: args.googleSearch }
              : {}),
            ...(Array.isArray(args.history) ? { history: args.history } : {}),
          }),
          signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
        });
        return sendToolResponse(id, res);
      }

      return send({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unknown tool: ${name}` },
      });
    } catch (err) {
      return send({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [
            {
              type: "text",
              text: err instanceof Error ? err.message : String(err),
            },
          ],
        },
      });
    }
  }

  if (id !== undefined) {
    send({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  }
}

let queue = Promise.resolve();

// Bounded line reader: a line over MAX_MESSAGE_BYTES is discarded up to its
// newline and answered with a JSON-RPC error, so the stream stays usable.
let chunks = [];
let lineBytes = 0;
let discarding = false;

function rejectOversize() {
  queue = queue.then(() =>
    send({
      jsonrpc: "2.0",
      id: null,
      error: {
        code: -32600,
        message: `Message exceeds ${MAX_MESSAGE_BYTES} bytes`,
      },
    }),
  );
}

function endLine() {
  if (discarding) {
    discarding = false;
    return;
  }
  const line = Buffer.concat(chunks).toString("utf8");
  chunks = [];
  lineBytes = 0;
  onLine(line);
}

process.stdin.on("data", (chunk) => {
  let start = 0;
  while (start < chunk.length) {
    const nl = chunk.indexOf(10, start);
    const end = nl === -1 ? chunk.length : nl;
    if (!discarding) {
      lineBytes += end - start;
      if (lineBytes > MAX_MESSAGE_BYTES) {
        discarding = true;
        chunks = [];
        lineBytes = 0;
        rejectOversize();
      } else {
        chunks.push(chunk.subarray(start, end));
      }
    }
    if (nl === -1) return;
    endLine();
    start = nl + 1;
  }
});
process.stdin.on("end", () => {
  if (!discarding && lineBytes > 0) endLine();
});

function onLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;
  queue = queue.then(async () => {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      send({
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32700,
          message: `Parse error: ${err instanceof Error ? err.message : String(err)}`,
        },
      });
      return;
    }
    try {
      await handleRequest(parsed);
    } catch (err) {
      send({
        jsonrpc: "2.0",
        id: parsed?.id ?? null,
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : String(err),
        },
      });
    }
  });
}
