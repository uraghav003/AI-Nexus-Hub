# Automation (n8n) Wrap Pattern

Sign-up / lead / task events -> n8n webhook -> validate -> route -> notify.

1. Front form POSTs JSON to a single configured webhook URL (env var,
   never hard-coded). Shared-secret header checked server-side.
2. n8n workflow: validate + dedupe (email/mobile), create workspace record,
   send OTP/welcome, notify admin, write audit entry.
3. Hub calls n8n only through the gate; n8n never receives client secrets
   or another workspace's data. Payload = minimum fields only.
4. Failures: queue + retry with backoff, dead-letter list for admin,
   user sees honest "pending" state, never fake success.
5. Self-host n8n on loopback/private network behind the gate; public
   exposure only via the webhook endpoint with secret + rate limit.
