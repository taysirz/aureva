# AURÉVA Chrome extension

This folder is the complete Chrome Manifest V3 extension source. Load this folder—not the project root—through `chrome://extensions` → Developer mode → Load unpacked.

## Main files

- `manifest.json` — Chrome extension configuration and permissions.
- `background.js` — service worker and central state coordinator.
- `content.js` — local page awareness and floating companion.
- `data-collection.js` — installation identity, consent and bounded progress sync.
- `growth-engine.js` — garden, activities, Focus and rewards.
- `account-client.js` — account API and session client.
- `research-analytics.js` — optional, separate research contribution pipeline.
- `popup.html` / `popup.js` — compact extension popup.
- `miniapp.html` — full-tab Grow, Focus, Protect, Coach and Setup experience.
- `dashboard.html` — detailed personal dashboard.
- `miniapp-layout.css` — final full-tab responsive rules, loaded after the shared theme layers.

## Service connection

`service-config.js` intentionally ships with an empty hosted API origin. After the matching AURÉVA backend is deployed and passes staging acceptance, run this from the extension folder:

```bash
node configure-publisher.cjs https://YOUR-DEPLOYED-AUREVA-HOST
```

The command writes only the public HTTPS origin. Secrets stay on the backend host.

## Privacy boundaries

Account sign-in does not enable progress sync. Progress sync is a separate choice and sends only the bounded summary described in the product disclosure. Research is a third, separate choice and is disabled by default. Current research eligibility uses self-attested adult age bands only; this is not verified age assurance. Operational state and classifier caches still use Chrome storage, so this is not a fully cloud-only application.

## Tests

Run `npm test` from this folder with Node.js 20 or newer. Automated tests do not replace Chrome visual acceptance or live account/database/email acceptance.

## Browser permissions

The extension does not request the broad `tabs` permission. It retains `contextMenus` because image-specific right-click actions use that API. `storage`, `alarms`, `webNavigation`, `declarativeNetRequest`, `idle` and `scripting` support saved state, scheduled work, navigation-aware behaviour, filtering, active/idle measurement and content-script recovery. HTTP/HTTPS host permissions support the in-page companion, browsing awareness and protection across websites.
