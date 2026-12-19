# Sari — Skills, Plugins & Automation Guide

## 1. 1-to-1 Orchestration Flow
`CMD` → `Lead AI (Sari)` → `Subagent Helpers (Skills)` → `Model Pipeline`

- **Skill Mode**:
  - `Skill: Auto` — Sari routes automatically based on your command.
  - `Developer Override` — Click any combination of `Planner`, `Researcher`, `Builder`, `Reviewer`, or `Web DeepSearch` in the UI (or pass `skills: [...]` to `POST /api/chat`).
- **Model Pipeline**:
  - `Auto (Local Pipeline)`: Ollama (`llama3.2:3b`, `llama3.2:3b-8k`, `gemma3:4b`, `llama3.2:3b-32k`, `llama3.2:3b-64k` on `11434`) → `llama.cpp` (`11435`) → LM Studio (`1234`) → Gemini (`gemini-3.5-flash-lite`) → OpenAI (`gpt-4o-mini`) → fallback.

## 2. Built-in Skills
| Skill | Purpose | Trigger / Endpoint |
| --- | --- | --- |
| `Planner` | Breaks down tasks into ordered steps | Auto default or UI toggle |
| `Researcher` | Gathers facts & context | Keywords (`research`, `find`, `compare`) or UI toggle |
| `Builder` | Writes & fixes code/configs | Keywords (`build`, `create`, `code`, `fix`) or UI toggle |
| `Reviewer` | Audits code, tests & security | Keywords (`review`, `check`, `audit`, `test`) or UI toggle |
| `DeepSearch` | Live web search (DuckDuckGo + Wikipedia) | `POST /api/search` or `Web DeepSearch` skill |
| `Doctor` | Background health & Ollama auto-healer | `GET /api/doctor`, `POST /api/doctor/run` |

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
- `sari_health` — Backend health, Doctor status, and active local/cloud providers
- `sari_models` — List discovered local & cloud models
- `sari_doctor` — Run Doctor diagnostics and auto-heal
- `sari_chat` — Send `command`, optional `model`, and `history`

## 6. Cloudflare Tunnel
- Run `pnpm run tunnel` (`cloudflared tunnel --url http://localhost:5000`) to expose Sari over HTTPS.
