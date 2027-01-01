# AI-NEXUS-HUB — Skills, Plugins & Automation Guide

## 1. 1-to-1 Orchestration Flow
`CMD` → `Lead AI (AI-NEXUS-HUB)` → `Subagent Helpers (Skills)` → `Model Pipeline`

- **Skill Mode**:
  - `Skill: Auto` — AI-NEXUS-HUB routes automatically based on your command.
  - `Developer Override` — Click any combination of `Planner`, `Researcher`, `Builder`, `Reviewer`, or `Web DeepSearch` in the UI (or pass `skills: [...]` to `POST /api/chat`).
- **Model Pipeline**:
  - `Auto (Local Pipeline)`: `llama.cpp` (`127.0.0.1:11435`, prioritizing `lfm2.5-350m` → `gemma-3-1b` → `qwen3.5:2b` → `qwen3-1.7b` → `qwen2.5-1.5b` → `llama3.2:3b` → `llama3.2:3b-64k` → `gemma3:4b` → `qwen3.5:4b`) → LM Studio (`127.0.0.1:1234`) → Gemini Interactions API (`gemini-helium` default / `gemini-3.5-flash-lite`, with `system_instruction`, stateful `previousInteractionId`, and `googleSearch` grounding + `citations`) → OpenAI (`gpt-4o-mini`) → fallback.
  - **Fast Mode (`-1` buffer)**: On by default (`fastMode: true`, `max_tokens: 128`, `temperature: 0.3`, last 1 turn only).

## 2. Built-in Skills
| Skill | Purpose | Trigger / Endpoint |
| --- | --- | --- |
| `Planner` | Breaks down tasks into ordered steps | Auto default or UI toggle |
| `Researcher` | Gathers facts & context | Keywords (`research`, `find`, `compare`) or UI toggle |
| `Builder` | Writes & fixes code/configs | Keywords (`build`, `create`, `code`, `fix`) or UI toggle |
| `Reviewer` | Audits code, tests & security | Keywords (`review`, `check`, `audit`, `test`) or UI toggle |
| `DeepSearch` | Live web search (DuckDuckGo + Wikipedia) | `POST /api/search` or `Web DeepSearch` skill |
| `Doctor` | Background health & local provider diagnostics | `GET /api/doctor`, `POST /api/doctor/run` |

## 3. Plugins & Webhook Automation
Connect any external app (n8n, Zapier, Make, Cloudflare Workers, custom APIs):
- **List plugins**: `GET /api/plugins`
- **Connect plugin**: `POST /api/plugins` with `{ "name": "n8n", "url": "https://..." }`
- **Disconnect plugin**: `DELETE /api/plugins?id=<plugin-id>`
- **Inbound AI Webhook**: `POST /api/webhook` with `{ "event": "task.run", "command": "...", "callbackUrl": "https://..." }` (optional `x-webhook-secret` header matching `WEBHOOK_SECRET` in `.env`).

## 4. Todo Queue API
- `GET /api/todos` — List tasks
- `POST /api/todos` — Add `{ "title": "..." }`
- `PATCH /api/todos` — Update `{ "id": "...", "done": true }`
- `DELETE /api/todos?id=...` — Remove task

## 5. MCP Tools (`mcp-server.mjs`)
- `nexus_health` — Backend health, Doctor status, and active local/cloud providers
- `nexus_models` — List discovered local & cloud models
- `nexus_doctor` — Run Doctor diagnostics and auto-heal
- `nexus_chat` — Send `command`, optional `model`, and `history`

## 6. Cloudflare Tunnel
- Run `pnpm run tunnel` (`cloudflared tunnel --url http://localhost:5000`) to expose the sign-up page and the `WEBHOOK_SECRET`-protected webhook over HTTPS. Chat and the rest of the API stay local.
