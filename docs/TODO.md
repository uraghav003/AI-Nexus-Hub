# TODO — bug hunt 2026-12-27 (user-style audit)

## Fixed in this PR
- [x] `/signup` page was not served by server (404) — now served, form posts to `/api/signup`
- [x] Sign-up webhook URL was client-side; now server-side env only, honest 503 when unconfigured, field/consent validation, double-submit guard
- [x] Nested designer sub-skills invisible to skills routing — recursive scan (depth 3, references skipped)
- [x] `/api/skills` leaked absolute filesystem paths — stripped from responses
- [x] CORS reflected any origin — now localhost/configured origins only
- [x] n8n `webhookPath` allowed `../` traversal — rejected + segments encoded
- [x] Webhook secret was sent to user-supplied callbackUrl — now only to env-configured callback

## Remaining (needs owner decision / bigger work)
- [ ] Auth on mutating APIs (`/api/memory`, `/api/plugins`, `/api/todos`, `/api/doctor/run`, `/api/n8n/trigger`) — anyone reaching the port can write; add token/gate auth before public exposure
- [ ] Rate limiting on `/api/chat`, `/api/signup`, `/api/webhook` (1-lakh scale + abuse)
- [ ] Plugin/callback URL SSRF guard (private/metadata ranges) beyond self-loop check
- [ ] CI workflow missing (GitHub integration lacks workflow permission — add via GitHub UI)
- [ ] Internal-name strip for public white-label (separate approved PR; git history note in PUBLIC-READY.md)
- [ ] Live OTP/backend + n8n workflow proof, 1-lakh load test proof
- [ ] Hub memory load proof, Colab GPU test proof
