import readline from "node:readline";

const API_BASE = process.env.SARI_API_BASE || "http://127.0.0.1:5000";
const FETCH_TIMEOUT_MS = 15000;
// Chat may wait on web search plus several model attempts.
const CHAT_TIMEOUT_MS = 180000;
const AUTH_HEADERS = process.env.SARI_ACCESS_TOKEN
  ? { "x-sari-token": process.env.SARI_ACCESS_TOKEN.trim() }
  : {};

const TOOLS = [
  {
    name: "sari_health",
    description:
      "Check Sari backend health, doctor status, and configured AI providers.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "sari_models",
    description:
      "List available local (llama.cpp on 11435/LM Studio) and cloud models in the Sari pipeline.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "sari_doctor",
    description:
      "Run the Sari developer Doctor diagnostic and auto-heal check.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "sari_chat",
    description: "Send a command or prompt to the Sari AI assistant backend.",
    inputSchema: {
      type: "object",
      properties: {
        command: {
          type: "string",
          description: "The command or question for Sari.",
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
      if (name === "sari_health") {
        const res = await fetch(`${API_BASE}/api/health`, {
          headers: AUTH_HEADERS,
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        const data = await res.json();
        return send({
          jsonrpc: "2.0",
          id,
          result: {
            ...(res.ok ? {} : { isError: true }),
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          },
        });
      }

      if (name === "sari_models") {
        const res = await fetch(`${API_BASE}/api/models`, {
          headers: AUTH_HEADERS,
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        const data = await res.json();
        return send({
          jsonrpc: "2.0",
          id,
          result: {
            ...(res.ok ? {} : { isError: true }),
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          },
        });
      }

      if (name === "sari_doctor") {
        const res = await fetch(`${API_BASE}/api/doctor/run`, {
          method: "POST",
          headers: AUTH_HEADERS,
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        const data = await res.json();
        return send({
          jsonrpc: "2.0",
          id,
          result: {
            ...(res.ok ? {} : { isError: true }),
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          },
        });
      }

      if (name === "sari_chat") {
        const res = await fetch(`${API_BASE}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...AUTH_HEADERS },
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
        const data = await res.json();
        return send({
          jsonrpc: "2.0",
          id,
          result: {
            ...(res.ok ? {} : { isError: true }),
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          },
        });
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
const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});
rl.on("line", (line) => {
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
});
