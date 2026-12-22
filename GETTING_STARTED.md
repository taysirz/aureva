# Getting started

## Install the extension

This is a clean AURÉVA starting point. It does not automatically import local state from another extension or previous project. Back up anything you need before replacing an older installation.


1. Extract the project folder to a location you will keep.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Choose `extension/` — the selected folder must contain `manifest.json`.
6. Refresh open tabs so the content scripts are loaded.

Use a separate Chrome profile for the first hands-on evaluation. Keep the extracted folder in the same location while the unpacked extension is installed.

## Run automated tests

Node.js 20 or newer is required.

```bash
cd extension
npm test

cd ../backend
npm install
npm test
```

The backend test suite uses temporary local stores and mock providers. It does not need production database credentials.

## Connect the hosted service

The distributed extension intentionally has an empty API origin. Deploy and accept the backend first, then configure the extension from the `extension/` folder:

```bash
node configure-publisher.cjs https://YOUR-DEPLOYED-AUREVA-HOST
```

This command sets the service origin only. Never place API keys, database URLs, owner tokens, SMTP credentials or signing secrets in the extension.

## Accounts and synchronisation

The source contains email/password registration, email verification, login, password reset, session management, linked devices, account export/deletion and account-level shared-garden sync. These features become usable only after the backend has PostgreSQL, HTTPS and SMTP configured. Signing in does not automatically enable progress sync or research.

Shared-garden sync carries the approved progress summary. It does not automatically upload private notes, complete browsing history, full URLs, page contents, credentials, settings or AI conversation history.

## Intelligence Research

The optional research pipeline is disabled by default. Its current eligibility implementation accepts self-attested adults only; that is not verified age assurance. Keep the pipeline disabled until age controls, consent wording, data purposes and requirements in every launch market have been reviewed.

## Not verified by local source tests

- Live PostgreSQL connectivity and production migrations.
- Real verification/password-reset email delivery.
- Hosted API deployment and domain configuration.
- Two-device account/sync behaviour against staging.
- Visual appearance in a real Chrome installation at narrow and wide window sizes.
- Independent security, privacy and legal acceptance.


Mini-app responsive layout notes: see `MINIAPP_LAYOUT_FIX.md`.
