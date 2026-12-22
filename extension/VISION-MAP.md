# Inherited AURÉVA 4.2.3 vision map

This file describes the inherited 4.2.3 architecture and provider responsibilities. It is retained for engineering history. AURÉVA's new brand, release boundaries and automatic visual-safety milestone are documented in the project-root `AUREVA_ENGINEERING_SCOPE.md` and `AUREVA_VISUAL_SAFETY_SPEC.md`.

This document describes the current 4.2.3 extension source and its documented architecture (including the 4.2.3 backend integration). A passing automated test covers only the path exercised by that test; it does not certify every real browser, website, provider, or deployment.

## 1. Life growth

- The plant uses long-term growth, adaptive points, a separate plant-health model, activity goals/timers, and safeguards against reward farming.
- Activity types include study, exercise, reading, hobbies/creative work, social connection, hydration, rest, coding/writing, chores, and custom activities.
- Automatic browsing rewards depend on confident productive signals, active foreground use, and a daily ceiling. Idle tabs and opening tabs alone must not create unlimited points; neutral or uncertain pages do not qualify as useful.
- Page-level corrections can override later automatic classification for a domain until reset. Corrections do not bypass explicit blocks or locked Focus access rules.
- Focus pauses scoring and active activity timers; distraction does not deduct accumulated points.

## 2. Digital awareness

- Check-ins use foreground browser activity as a proxy, not a claim about all Windows application use.
- Routine windows, category transitions, dwell/scroll signals, page corrections, and site learning feed local tracking and contextual coaching.
- Supported feed/doomscroll signals use escalating reminders and a configured stop, with reset rules and correction paths.
- Browser signals are estimates: they cannot prove intent or that a user completed an offline action.

## 3. Digital protection

- Bundled ad/tracker rules and optional approved community lists are applied locally, with validation and last-known-good recovery.
- User-maintained explicit block rules are separate from page usefulness classification.
- Focus/Garden Guard allowlisting controls access only. It is not a list of useful sites and does not determine growth points.
- Strict Focus cannot be ended early from inside the extension, but an extension cannot prevent itself from being disabled/uninstalled or control other browsers and apps.

## 4. AI brain — public and developer modes

- **Public hosted mode:** one configured primary cloud model handles the extension's public AI tasks through the separate backend. Ordinary users do not select a provider/model or enter a provider key.
- **Consent:** one explicit, remembered Settings choice gates a minimal progress-summary sync and the disclosed hosted-AI features. There is no repeated prompt on each visit and no separate hosted-AI checkbox.
- **Developer/local mode:** the wider project has a separate local-development profile that can use Qwen through a local backend. This is not the public user's required configuration and is not the same as the one-model hosted mode.
- Page usefulness still depends on page signals, confidence checks, and user corrections. Classification can be wrong; site/domain alone is not a perfect indication of usefulness.
- AI-generated-content notices use explicit visible disclosure labels/metadata. The detector does not claim to identify unlabeled AI-generated text or images.
- AI suggestions do not award points, change protection rules, or override independent safety gates.

## 5. Data ownership and consent

- Extension data stays in local Chrome extension storage by default. After the user accepts the one-time choice, automatic sync sends only the strict progress-summary schema: plant totals and dates, activity types/durations/points, Focus durations, and daily browsing-category totals. URLs, domains, page titles/text, private notes, settings, protection lists and AI conversations stay local.
- Installation authentication secrets are intended to be filtered from sync/export payloads, but users should still treat exported JSON as private.
- The service operator can access data stored by the backend. The configured AI provider receives relevant context for hosted AI tasks, potentially including page context when page understanding runs.
- Turning consent off disables future sync/hosted AI after the server receives revocation; prior stored snapshots are not automatically erased. Deletion is a separate operation/request.
- The full local export may contain private settings/tokens and must not be committed publicly.

## 6. Interfaces

- Toolbar popup, floating widget, dashboard, mini-app, and in-page notification UI share the extension's state and growth logic.
- The dashboard and mini-app use the midnight-glass dark theme; domain-control settings distinguish explicit site access/blocking from page usefulness.

## 7. Verification and known limits

- This GitHub repository includes selected client/source-level Node tests. Backend integration/security tests remain with the separately maintained backend source.
- Test coverage does not prove live hosted-provider quality/latency, exact behavior on every website, downloaded community-list availability, or complete interactive Chrome acceptance.
- `service-config.js` points at the existing project HTTPS service origin. Hosted sync/AI still depend on the matching 4.2.3 backend being deployed and healthy.
- Public backend mode requires PostgreSQL and refuses to collect user data with the development JSON store. Hosting-level backups, tenant isolation, deletion/retention checks, monitoring, abuse controls and an independent security/privacy review are still required before broad public use.
- Chrome extensions cannot control other apps/browsers or prove a person performed a real-world activity.


## 4.2.3 — one-time consent and minimal progress sync

- The user makes one remembered Settings choice: allow progress sync/hosted AURÉVA AI, or keep data on this device. The choice is not requested again on ordinary visits; it can be changed in Settings.
- The upload payload is a strict progress summary only: plant totals/dates, bounded recent completed activity summaries, bounded Focus-session summaries and daily browsing-category totals for up to 90 days.
- Website addresses/domains, page titles/text, profile and routine notes, wellbeing notes, settings, protection lists, corrections, AI conversations/memory and credentials remain local and are rejected by the backend schema if included in a sync request.
- AI task requests are separate from progress sync and transmit only bounded task context when the user invokes a feature or the disclosed page-understanding process runs.
- The server replaces earlier full-data snapshots with the new summary when the first 4.2.3 sync arrives. Records that are never synced again remain until the user deletes them from the privacy tools.
- Groq remains a separate product-operations capability; no end-user 18+ allowlist is used. The adult Customer/account owner administers the API account.
- Gemini retains its separate adult-only deployment and installation gate. A self-declared age checkbox is not an eligibility override.

## 4.0.0 protection and intervention additions

- In-page reminder cards collapse into a compact, dismissible dock. The distraction card can start an explicitly user-selected Focus session, pause the current site for 15 minutes, or snooze reminder notifications for 10 minutes. Snoozing does not override the saved blocking policy.
- The existing active browsing guard remains responsible for time thresholds and user-configured block-vs-remind behavior. Feed scrolling continues to use active-scroll evidence rather than time with a tab merely open.
- `ad-cosmetic.js` complements request-level Declarative Net Request filtering by hiding a narrow set of common, explicitly marked ad slots.
- `adult-content-guard.js` blurs an individual bounded content card only if the source page publishes an explicit mature/NSFW marker or clear age/content-rating label. The community domain list remains the main adult-site filter.
- AI-generated notices use explicit visible disclosure labels or structured source metadata. No visual or writing-style detector is presented as proof of AI authorship. If no clear marker is found, content is left alone.
- The content-origin and mature-content page checks are local-only. They do not upload page text, images, or the result of these checks. DOM scanning is rate-limited to reduce page overhead.


## 4.1.0 Gemini visual intelligence

Gemini is a separate, optional multimodal feature; it does not replace Ollama coaching or Groq's separate product-operation capabilities. An administrator-approved installation that meets the Gemini deployment restrictions can explicitly select a public image from the Chrome context menu for description, chart/diagram explanation or accessibility description. The image is fetched without cookies/referrer, re-encoded locally to metadata-stripped WebP (max 1600 px), shown in a preview, and sent only after a second explicit confirmation. Pending images and results are temporary session data. The backend keeps the API key private, requires current consent plus the adult administrator's deployment/allowlist gates, applies request limits and calls the Interactions API with `store:false`. The extension feature is disabled by default and must never be enabled for under-18 installations.


## 4.2.3 Groq Product Intelligence

Groq is deliberately separate from the generic Ollama AI route. Its new Product Intelligence feature translates a user's short instruction into a constrained local-settings proposal or explains a redacted technical status snapshot. The API uses strict structured output, a server-side allowlist and quotas. The extension validates proposals independently and requires a direct user confirmation. Groq does not receive browsing history, page text, raw logs or private notes, and it does not silently take over Ollama coaching/classification when unavailable. The adult Groq Customer/account owner administers the account; end-user installations are not subject to a separate 18+ age allowlist, subject to the Customer's applicable legal and privacy responsibilities.

## 4.2.3 Generic AI and consent regression fix

The backend explicitly resolves the cloud-processing permission used by the generic AI routes: public requests require the matching current Setup consent already verified against the installation record; local/hybrid requests require the separate request-level cloud-AI permission. The generic cloud-processing route is pinned to the configured AURÉVA intelligence service. Provider routing is isolated from the consumer-facing feature layer.
