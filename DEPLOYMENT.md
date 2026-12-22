# AURÉVA deployment guide

This guide covers the hosted service. Keep all credentials in the hosting provider's private environment store. Never place secrets in the extension, repository, screenshots or handover documents.

## Architecture

- Node.js 20+ web service using `backend/` as its root directory.
- Managed PostgreSQL in the same region where possible.
- HTTPS public API origin.
- Transactional email service for account verification and password recovery.
- Private environment variables configured in the hosting provider's secret store.

Public mode requires durable PostgreSQL. The local JSON store is for development only.

## Deploy the backend

Set the service root directory to `backend/`.

- Build command: `npm install`
- Start command: `npm start`
- Runtime: Node.js 20 or newer

Set `DATABASE_URL` to the database's private connection URL. Configure `AUREVA_DATABASE_SSL` to match the database provider's requirements. Start with the example pool size and tune only after measuring actual connection usage.

## Required environment

```text
AUREVA_PUBLIC_MODE=true
HOST=0.0.0.0
PORT=<hosting-provided-port>
DATABASE_URL=<private-postgresql-connection-url>
AUREVA_PUBLIC_BASE_URL=https://<exact-api-origin>
AUREVA_TOKEN_SECRET=<private-random-secret-at-least-48-bytes>
AUREVA_OWNER_ADMIN_TOKEN=<different-private-random-token-at-least-48-bytes>
AUREVA_SMTP_HOST=<smtp-host>
AUREVA_SMTP_PORT=587
AUREVA_SMTP_SECURE=false
AUREVA_SMTP_USER=<smtp-user>
AUREVA_SMTP_PASS=<smtp-secret>
AUREVA_SMTP_FROM=<verified-sender-address>
AUREVA_RESEARCH_ENABLED=false
```

Use the SMTP provider's documented TLS mode. Port 465 generally uses implicit TLS; port 587 commonly uses STARTTLS.

Other optional settings are documented in `backend/.env.example`. Keep optional AI capabilities disabled until their configuration, data handling and disclosures have been reviewed.

## Research secrets

Keep Intelligence Research disabled during account deployment. Only consider activation after launch-market, age, consent, privacy and legal review. The feature requires two independent random values:

```bash
openssl rand -hex 48
openssl rand -hex 48
```

Store them only in the private host environment:

```text
AUREVA_RESEARCH_ENABLED=true
AUREVA_RESEARCH_HASH_SECRET=<first-random-value>
AUREVA_RESEARCH_ENCRYPTION_SECRET=<different-random-value>
AUREVA_RESEARCH_MIN_GROUP_SIZE=10
```

Keep both values stable. Rotation requires a planned data migration; losing them prevents grouping, decrypting or deleting existing encrypted records correctly.

## Configure the extension

After staging passes the account and database checks, configure the API origin from `extension/`:

```bash
node configure-publisher.cjs https://YOUR-DEPLOYED-AUREVA-HOST
```

The origin must match the exact HTTPS backend that passed acceptance. This tool does not insert keys or secrets.

## Health and backups

Verify `/health` reports a ready service backed by PostgreSQL, with durable storage and a healthy database. Enable hosting-provider backups or point-in-time recovery where available. Run `npm run verify:database` from `backend/`, and test a restore periodically.

Keep the token-signing secret stable. Restrict access to the owner token, host settings and database credentials by role. Use MFA on hosting accounts and audit privileged access.

## Release gate

Do not announce public availability until the hosted API, PostgreSQL, SMTP, backups, monitoring, owner access controls, privacy notices and Chrome acceptance have all been tested. A passing source test suite is not proof of a live deployment.
