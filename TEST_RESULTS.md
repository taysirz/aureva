# AURÉVA automated verification

These results are from the source package assembled for AURÉVA. Automated tests do not replace live Chrome, PostgreSQL, SMTP, hosting, security or legal acceptance.

## Passed checks

- Extension automated test suite: passed (24 test scripts).
- Backend automated test suite: passed (17 test scripts).
- JavaScript and CommonJS syntax: passed (85 files across extension and backend).
- JSON parsing: passed (4 files).
- CSS parsing: passed (13 stylesheets).
- Mini-app responsive layout regression checks: passed, including a section-independent full-width shell, no reserved right-side scrollbar gutter, exactly one document-level vertical scroll owner, single-line `0 GROWTH POINTS`, a flexible `OUTSIDE NOW` text column that moves to its own full-width row at 360px and below, five compact single-line navigation labels, and consistent width across Grow, Focus, Protect, Coach and Setup.
- Legacy-project cleanup scan: no former project names, DG-prefixed identifiers, old local-state keys, or old service headers remain in the source.
- Extension permission audit: redundant `tabs` permission removed; `contextMenus` retained because image-specific context menu actions use it.
- AI fallback checks: missing, unavailable and unconfigured AI services produce clear user-facing status rather than a broken-looking interface.

## Live acceptance still required

The headless Chromium renderer did not produce a screenshot in this environment, so these are automated source/layout checks rather than visual sign-off.

1. Install the unpacked extension in Chrome and visually inspect the popup, floating companion, mini-app and dashboard at narrow and wide sizes.
2. Verify the dashboard notification remains fixed in the viewport while scrolling.
3. Deploy the matching backend with PostgreSQL and SMTP, then verify registration, email verification, password reset, session management, device linking and shared-garden sync.
4. Configure the exact HTTPS API origin only after backend staging acceptance.
5. Keep Intelligence Research disabled until launch-market, age, consent and privacy requirements have been reviewed and approved.
6. Verify backups, restore, owner access controls and monitoring before public launch.

## Important packaging boundary

The extension ships with an empty hosted API origin. Source-level account, sync and research code does not mean a live service has been deployed. The package does not include production secrets or connect to an existing hosted service. Its AURÉVA-namespaced local storage is a clean starting point and does not automatically import state from another extension or previous project.
