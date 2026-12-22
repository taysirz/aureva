# AURÉVA backend deployment settings

## Hosting layout

- Node.js 20+ web service.
- Managed PostgreSQL in the same region where possible.
- Service root: `backend/` for a full project checkout.
- Build: `npm install`.
- Start: `npm start`.

## Required public settings

```ini
AUREVA_PUBLIC_MODE=true
HOST=0.0.0.0
PORT=<hosting-provided-port>
DATABASE_URL=<private-postgresql-url>
AUREVA_PUBLIC_BASE_URL=https://<exact-api-origin>
AUREVA_TOKEN_SECRET=<private-random-secret-at-least-48-bytes>
AUREVA_OWNER_ADMIN_TOKEN=<different-private-random-secret-at-least-48-bytes>
AUREVA_ALLOWED_ORIGINS=chrome-extension://*
AUREVA_DATABASE_SSL=false
AUREVA_PG_POOL_SIZE=5
AUREVA_SNAPSHOT_INTERVAL_HOURS=168
AUREVA_SNAPSHOT_RETENTION_DAYS=365
AUREVA_MAX_JSON_BYTES=8388608
AUREVA_PUBLIC_AI_PER_MINUTE_LIMIT=6
AUREVA_PUBLIC_AI_PER_DAY_LIMIT=80
```

Match the database SSL setting to the hosting provider. Keep signing and owner secrets private and stable.

## Hosted AI with automatic fallback

For a Cloudflare-first public deployment, add these private service environment variables:

```ini
AI_PROVIDER=cloudflare
CLOUDFLARE_ACCOUNT_ID=<32-character-cloudflare-account-id>
CLOUDFLARE_API_TOKEN=<private-workers-ai-api-token>
CLOUDFLARE_AI_MODEL=@cf/openai/gpt-oss-20b
AI_GROQ_FALLBACK_ENABLED=true
GROQ_AI_FALLBACK_OWNER_APPROVED=true
GROQ_AI_FALLBACK_PER_MINUTE_LIMIT=5
GROQ_AI_FALLBACK_PER_DAY_LIMIT=40
GROQ_AI_MODEL=openai/gpt-oss-20b
```

The Cloudflare token should have Workers AI access. The Groq fallback key is read from
`GROQ_AI_API_KEY`; when absent, the backend reuses the existing `GROQ_PRODUCT_API_KEY`.
This avoids requiring a second Groq key but means main-AI fallback and Product Intelligence
share the same Groq account limits.

Cloudflare daily-allocation exhaustion (HTTP 429), billing exhaustion (HTTP 402), capacity
errors, timeouts and transient 5xx/network failures automatically trigger one Groq attempt,
but only after the adult service owner sets `GROQ_AI_FALLBACK_OWNER_APPROVED=true`. The
fallback is capped at 5 requests per minute and 40 per day per running backend instance.
These are AURÉVA guardrails, not a replacement for provider account-level limits.
Invalid Cloudflare credentials and invalid model/request errors do not silently fall back.
On Cloudflare's Free plan, the daily Workers AI allocation is 10,000 Neurons; requests fail
when exhausted. Avoid enabling paid overages unless the service owner explicitly chooses them.

## Account email

```ini
AUREVA_SMTP_HOST=<smtp-host>
AUREVA_SMTP_PORT=587
AUREVA_SMTP_SECURE=false
AUREVA_SMTP_USER=<smtp-user>
AUREVA_SMTP_PASS=<smtp-password>
AUREVA_SMTP_FROM=<verified-sender>
```

Use TLS settings specified by your email provider. Verify registration and password-recovery emails on staging.

## Intelligence Research

Keep disabled by default:

```ini
AUREVA_RESEARCH_ENABLED=false
AUREVA_RESEARCH_MIN_GROUP_SIZE=10
AUREVA_RESEARCH_HASH_SECRET=<independent-random-secret-at-least-48-bytes>
AUREVA_RESEARCH_ENCRYPTION_SECRET=<different-independent-random-secret-at-least-48-bytes>
```

The two research secrets must be independent and kept stable. Do not enable the pipeline until age, consent, purpose and launch-market requirements have been reviewed.

## Optional AI integrations

The product features are provider-neutral in the interface. Actual processor credentials belong only in the host environment. Use the exact provider-specific variables in `.env.example` only after checking current provider terms and data handling. Keep optional integrations off until accepted.

## Acceptance

1. Deploy the backend and inspect `/health`.
2. Require PostgreSQL durable storage and healthy database status.
3. Run `npm run verify:database`.
4. Test verification/reset email delivery.
5. Test registration, login, session revocation, device link/unlink, shared-garden sync, export and deletion.
6. Test backups and a restore.
7. Connect the extension only to the accepted HTTPS API origin.
