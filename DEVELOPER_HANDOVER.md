# AURÉVA developer handover

## Product identity

- Product: **AURÉVA**.
- Organisation: TOLEVU.
- Tagline: **Illuminate the Everyday**.
- The plant is the central experience and represents the person's wider life; it is not a punishment meter.
- Use AURÉVA-owned language in ordinary product UI, such as AURÉVA Intelligence and AURÉVA Powerhouse. Name actual external processors in the relevant privacy disclosures and operator documentation.

## Extension architecture

- `background.js` is the Manifest V3 service worker and central state coordinator.
- `content.js` handles local page observation/classification and the floating companion.
- `data-collection.js` manages installation identity, consent and bounded progress sync.
- `growth-engine.js` contains plant, activity, Focus and points logic.
- `account-client.js` handles account and session API calls.
- `research-analytics.js` buffers temporary research samples and uploads only when the separate preference is active.
- `popup.html`, `miniapp.html` and `dashboard.html` are the primary product surfaces.
- `miniapp-layout.css` is the final responsive layer for the full-tab mini-app.

## Backend architecture

- Node.js API: `backend/server.js`.
- Public mode requires PostgreSQL; JSON storage is local-development only.
- `storage.js` manages installation/progress data and PostgreSQL schema setup.
- `account-service.js` provides account identity, email verification, sessions, linked devices, export/deletion and shared-garden sync.
- `research-policy.js` validates the restricted research-event schema.
- `owner-dashboard.*` provides the protected operator reporting surface.

## Account capability

The source includes email/password registration, verification, login, password reset, database-backed sessions, linked-device listing/unlinking, session revocation, account export/deletion and bounded account-level shared-garden sync. Shared garden combines permitted progress-summary contributions from linked installations. It is not a full copy of every local setting, private note, page content, URL, credential or AI conversation.

These functions are not live until the backend is deployed with PostgreSQL, HTTPS and SMTP, then connected to the extension.

## Data boundaries

- The extension still stores operational state, settings and classifier cache in Chrome storage. This package is not a fully cloud-only rewrite.
- Account creation, progress sync and research participation are separate choices.
- Progress sync sends the approved bounded summary only.
- Research is disabled by default. The current implementation accepts self-attested adults only; it does not verify age and does not support under-18 research.
- Research events are limited to hostname, date, active seconds, broad category and coarse purpose. Full URLs, page text, search terms, messages, form inputs and private notes are not in the event schema.
- Research uses session-only retry storage, encrypted hostnames, pseudonymous account/device keys, bounded retention and minimum-group reports.
- Sensitive-domain exclusion is heuristic, not exhaustive.

## Security boundary

- Never put database credentials, SMTP credentials, signing keys, AI provider keys or the owner token in extension code.
- The owner dashboard uses `AUREVA_OWNER_ADMIN_TOKEN` as a bearer-token gate. It is not a founder identity system or MFA.
- Hosting/database administrators may have technical access unless access roles and infrastructure permissions are independently restricted.
- Use least-privilege roles, MFA, audit logs, strong secrets and tested backups before public deployment.
- Keep research disabled until purposes, age safeguards, consent and applicable market requirements are approved.

## Service configuration

`extension/service-config.js` intentionally ships with an empty hosted API origin. After deploying and accepting the matching backend, configure it with:

```bash
cd extension
node configure-publisher.cjs https://YOUR-DEPLOYED-AUREVA-HOST
```

## Required external setup

- Managed PostgreSQL and `DATABASE_URL`.
- Public HTTPS API and `AUREVA_PUBLIC_BASE_URL`.
- Private `AUREVA_TOKEN_SECRET` and `AUREVA_OWNER_ADMIN_TOKEN`.
- SMTP sender and private credentials.
- Staging tests for registration, verification, login, reset, session revocation, device linking, sync, export and deletion.
- Backup/restore verification and security/privacy review.

## Continuation prompt

Continue development of AURÉVA from this source package. Treat this repository as the complete project source. Preserve its existing behaviour unless a change is justified by a test or a clearly identified defect. Before claiming completion, run both automated test suites, validate all manifest and HTML assets, scan for secrets, and distinguish source-level verification from live Chrome, PostgreSQL, SMTP and hosted-service acceptance. Never invent deployment credentials or claim an untested live service is working.


Mini-app responsive layout notes: see `MINIAPP_LAYOUT_FIX.md`.
