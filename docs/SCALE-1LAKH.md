# Scale Note — 1 Lakh Users, No Slowdown

Design targets, not a load-test claim. Proof = load test before launch.

- Stateless app servers behind load balancer; horizontal scale, no sticky
  sessions. Static front on CDN/cache.
- Database: connection pooling, indexes on workspace_id/email, read replica
  for dashboards, pagination everywhere (no full-table lists).
- Queue heavy work (AI calls, media, automation) — user gets fast ack +
  status, workers scale separately. Per-workspace rate limit + budget cap.
- Cache: hot config/skills registry in memory/Redis; model routing picks
  fast model first, heavy model only when needed.
- Observability: p95 latency, queue depth, error rate alerts; degrade
  gracefully (queue/pending) instead of timing out.
- Load test plan: staged 1k -> 10k -> 100k virtual users on staging,
  sign-up + chat + dashboard paths, publish p95/error results.
