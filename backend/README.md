# AURÉVA backend

Node.js 20+ API for AURÉVA accounts, PostgreSQL persistence, progress sync and optional Intelligence Research.

## Run locally

```bash
cp .env.example .env
npm install
npm test
npm start
```

Local development uses the JSON store by default. Public mode requires durable PostgreSQL and refuses to start without it.

## Public deployment

Use `backend/` as the service root directory, `npm install` as the build command and `npm start` as the start command. Configure:

- `AUREVA_PUBLIC_MODE=true`
- `HOST=0.0.0.0`
- `DATABASE_URL` with the private PostgreSQL connection string
- `AUREVA_PUBLIC_BASE_URL` with the exact HTTPS API origin
- `AUREVA_TOKEN_SECRET` and a separate `AUREVA_OWNER_ADMIN_TOKEN`
- SMTP settings for email verification and password reset

See `../DEPLOYMENT.md` and `DEPLOYMENT_SETTINGS.md` for the full variable list and operational checks.

## Accounts and shared garden

The account API supports registration, email verification, login, password reset, database-backed sessions, linked devices, session revocation, export, deletion and shared-garden sync. Progress sync requires separate consent on each linked device and uploads only the bounded progress summary. Account creation does not automatically enable sync or research.

## Optional intelligence capabilities

Consumer-facing feature names are AURÉVA Product Intelligence and AURÉVA Visual Insight. Their upstream processors are configured only on the server, never in the extension. The relevant user disclosures identify external processors and the data each feature sends. Keep optional capability flags disabled until their configuration, permissions and launch-market requirements have been reviewed.

## Research

`AUREVA_RESEARCH_ENABLED=false` by default. The current implementation accepts self-attested adults only, which is not verified age assurance. The event schema is limited to hostname, date, active seconds, broad category and coarse purpose; it excludes full URLs, page contents, messages, forms and private notes. Reports are aggregated and suppress groups below the configured threshold. See `../INTELLIGENCE_DATA.md`; do not enable the service before age, consent, privacy and legal review.

## Operations

- `/health` exposes service readiness and storage health.
- `/owner-dashboard` is a protected operator dashboard gated by `AUREVA_OWNER_ADMIN_TOKEN`.
- `npm run verify:database` checks PostgreSQL connectivity, required schema and indexes.
- Configure hosting-level database backups and test restore procedures.

The owner token is a bearer-token gate, not a founder MFA system. Restrict hosting/database privileges, enable MFA on provider accounts and audit privileged access before production.
