# AURÉVA

**Illuminate the Everyday.**

AURÉVA is a personal digital-wellbeing companion for Chrome. It brings together a living garden, intentional browsing, Focus, protection tools, personal accounts and a carefully separated intelligence system.

## Project map

- `extension/` — Chrome extension, popup, floating companion, full-tab mini-app, dashboard and browser-side logic.
- `backend/` — Node.js API, PostgreSQL persistence, account services, synchronisation and optional research ingestion.
- `GETTING_STARTED.md` — install the extension and run the automated checks.
- `DEPLOYMENT.md` — configure the hosted API, PostgreSQL and email delivery.
- `DEVELOPER_HANDOVER.md` — architecture, boundaries and continuation notes.
- `INTELLIGENCE_DATA.md` — the current analytics data contract and safeguards.
- `TESTING_GUIDE.md` — manual acceptance checklist.
- `TEST_RESULTS.md` — checks run for this source package.

## Product principles

1. AURÉVA is free to use.
2. The garden represents a person's wider life, not a punishment score.
3. Everyday interface language is AURÉVA-owned and human. External processors are named in the relevant privacy disclosures, not promoted as product features.
4. Account creation, progress synchronisation and optional research participation are separate choices.
5. Private notes, full URLs, page contents, form fields, messages and credentials are not part of the research-event schema.
6. Research is disabled by default and must remain disabled until the launch-market, age, consent and privacy requirements have been reviewed.

## Current deployment status

This archive is a complete source package, not a deployed service. The extension intentionally ships with its hosted API origin blank. Account registration, email verification, cloud synchronisation and research uploads require the matching backend to be deployed with PostgreSQL and SMTP, then connected using the documented configuration command.

The source has automated tests, but it has not been visually accepted in a live Chrome profile or verified against a live hosted database/email service in this workspace.

## Quick start

1. Read `GETTING_STARTED.md`.
2. Load `extension/` through `chrome://extensions` → Developer mode → Load unpacked.
3. Run `npm test` from `extension/`.
4. Follow `DEPLOYMENT.md` before connecting hosted accounts or real user data.

Node.js 20 or newer is required for the backend.


Mini-app responsive layout notes: see `MINIAPP_LAYOUT_FIX.md`.
