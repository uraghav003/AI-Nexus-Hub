# Sign-Up + Admin Form Design

Front page: `public/signup.html` (static design, no data stored by itself).

## Fields
- Full name, work email, mobile (OTP verify), password (hashed server-side)
- Workspace/company name, role (Owner/Admin/Member), team size
- Use case (app/dashboard/website/design/automation), consent checkbox
  (unchecked by default), terms + privacy links

## Admin info (after sign-up, admin-only panel)
- Workspace settings, members + roles, API keys (names/status only, values
  shown once at creation), automation webhook status, usage/budget caps,
  audit log, data export/delete requests.

## Privacy / safety
- Personal details never shown to other users/workspaces; admin sees only
  own workspace. Row-level access control per workspace_id on every query.
- Passwords hashed (argon2/bcrypt), OTP rate-limited, sessions httpOnly,
  CSRF protection, audit log for admin actions.
- Form posts only to the configured automation webhook (see N8N-WRAP.md);
  no personal data in repo, logs, or analytics.
