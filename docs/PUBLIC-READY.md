# Public-Ready Audit & Strip Plan (2026-12-27)

## Audit result (read-first)
- No real credential values found in the public tree. Only environment-variable
  NAMES (e.g. provider API key names, webhook secret name) and dummy test
  values in tests. Keep it that way: values live only in host env / secret store.
- Internal codenames, owner-approval names, company/brand references and
  private architecture notes ARE present across: README, docs chart,
  skills guide, agent skill files, server/UI strings, MCP tool names,
  env-var names, and test fixtures.
- Personal contact details: none found in the audited tree.

## Strip plan (before promoting publicly)
1. Rename product surface to a neutral public name everywhere (UI title,
   orchestrator name, MCP tool names, env-var names) — one rename PR, tests updated.
2. Replace owner/company/brand references with generic roles: Owner, Admin,
   Workspace, Brand Kit (configurable per deployment).
3. Move internal architecture chart + private routing notes out of the public
   repo (private docs); public repo keeps only generic gate/separation rules.
4. Designer skills: make brand/compliance references configurable templates,
   not a specific company.
5. History note: renaming files does not erase git history. If internal names
   must disappear completely, publish from a fresh history / new repo snapshot.
6. Add SECURITY.md, PRIVACY.md, .env.example (names only), licence choice.
7. Gate: secret scan + internal-name grep must pass in CI before release.

## This PR
Adds the public pack (master prompt, sign-up/admin design, automation wrap,
scale note, representative hello flow, env template, security/privacy).
It does NOT rename existing internal surface — that is step 1 above,
owner-approved separately so nothing breaks silently.
