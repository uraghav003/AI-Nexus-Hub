---
name: Nexus Auth Session Pattern
description: How Nexus frontend persists and sends session IDs to the Express API
---

**Rule:** Session IDs are stored in `localStorage` under the key `nexus_session_id` and sent on every API request as `Authorization: Bearer <session-id>`.

**Why:** The generated `customFetch` uses `_authTokenGetter` (Bearer token) not cookies. The API server's `requireAuth` middleware accepts sessions from three sources: `x-session-id` header, `Authorization: Bearer <token>`, or cookie — in that priority order.

**How to apply:**
- On login success: `localStorage.setItem('nexus_session_id', data.sessionId)`
- In `main.tsx`: `setAuthTokenGetter(() => localStorage.getItem('nexus_session_id'))`
- On logout: clear `localStorage.removeItem('nexus_session_id')` and invalidate queries
- Server `requireAuth` in `artifacts/api-server/src/lib/auth.ts` extracts from all three sources
