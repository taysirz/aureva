# AURÉVA manual acceptance guide

Automated tests do not install the extension or exercise a live hosted service. Use a disposable Chrome profile and a staging deployment.

## Chrome install and UI

- [ ] Load `extension/` from `chrome://extensions` → Developer mode → Load unpacked.
- [ ] Confirm the service worker starts without errors and all manifest resources load.
- [ ] Inspect popup, floating companion, full-tab mini-app and dashboard.
- [ ] Inspect widths around 320px, 360px, 390px, 560px and desktop.
- [ ] Confirm task titles wrap at word boundaries and the status badge moves to a second row below 360px.
- [ ] Confirm all five mini-app tabs fit on one line: Grow, Focus, Protect, Coach, Setup.
- [ ] Confirm subtitle truncates with ellipsis rather than clipping the header.
- [ ] Confirm the document viewport is the mini-app's only vertical scroll owner.
- [ ] Confirm dashboard feedback stays fixed in the viewport while the page scrolls.
- [ ] Check the cotton-candy lavender/pink/purple/mist-blue palette with warm gold details and readable contrast.
- [ ] Check reduced-motion and keyboard focus states.

## Browser behaviour

- [ ] Test active tab tracking, tab switches, idle/visibility changes and SPA navigation.
- [ ] Verify editable fields, forms and private-message regions are excluded from ordinary page text extraction.
- [ ] Check Focus, Garden Guard, distraction guard, blocklists, adult-site protection, ad filtering, reminders, objectives and activity timers.
- [ ] Confirm growth points do not duplicate and distracting browsing does not damage the plant.
- [ ] Check settings persistence and service-worker restart recovery.

## Accounts and cloud

- [ ] Deploy the matching backend with PostgreSQL and SMTP on staging.
- [ ] Verify `/health` reports a healthy PostgreSQL-backed service.
- [ ] Configure the exact HTTPS API origin using `configure-publisher.cjs`.
- [ ] Register a controlled test account and receive verification email.
- [ ] Test verification, login, logout, password reset and invalid/expired tokens.
- [ ] Revoke a session and confirm it can no longer access the account.
- [ ] Link two Chrome profiles/devices to one account.
- [ ] Enable progress sync separately and verify shared-garden merging.
- [ ] Confirm account creation alone does not enable progress sync or research.
- [ ] Test account export and password-confirmed deletion.

## Intelligence Research (keep disabled until approval)

- [ ] Confirm `AUREVA_RESEARCH_ENABLED=false` by default.
- [ ] Complete launch-market privacy, age and consent review before activation.
- [ ] Verify age is not inferred from browsing and self-attestation is not described as age verification.
- [ ] With approved adult test accounts, test opt-in, withdrawal, exclusions, event bounds, duplicate rejection and rate caps.
- [ ] Verify below-threshold reports are suppressed and groups meeting the minimum threshold are aggregated.
- [ ] Verify reports contain no account IDs, installation IDs, emails or individual timelines.
- [ ] Verify withdrawal stops future uploads and removes live contribution records.
- [ ] Test retention cleanup and database restore.

## Security and operations

- [ ] Keep database, SMTP, provider, signing and owner secrets out of extension files.
- [ ] Enable MFA on hosting and database provider accounts.
- [ ] Restrict privileged host/database access and verify audit logging.
- [ ] Test backup and restore before allowing real users.
- [ ] Obtain independent security, privacy and legal review before broad public use.
