# Publishing AURÉVA source

This repository contains an unpacked Chrome extension and a separate Node.js backend.
The extension can be loaded locally from `extension/`; it is not automatically a Chrome
Web Store release.

Before creating a public or store-distributed package:

1. Deploy the matching backend with PostgreSQL and SMTP.
2. Complete account, sync, data-export/deletion and security acceptance in staging.
3. Keep Intelligence Research disabled until market-specific consent, age and privacy
   requirements are reviewed.
4. Configure `extension/service-config.js` with the verified HTTPS backend origin using
   `node configure-publisher.cjs https://<exact-origin>`.
5. Run both extension and backend test suites.
6. Complete the manual Chrome acceptance checklist.
7. Scan the package to ensure no `.env`, secrets, database credentials or owner tokens
   have been included.

Chrome requires a numeric extension manifest version for update compatibility. That
metadata is internal browser machinery and is not part of the AURÉVA product name or
user-facing branding.
