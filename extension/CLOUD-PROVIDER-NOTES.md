# AURÉVA — provider responsibilities

This describes the current hosted-AI routing. Provider names belong in accurate privacy notices and service diagnostics, not in the main product branding.

## Cloudflare Workers AI — primary user and browsing intelligence

Cloudflare Workers AI owns hosted page understanding/classification, Coach, personal routine planning and proactive behaviour interpretation in public deployments. The primary model is `@cf/openai/gpt-oss-20b`. Requests require the current affirmative AURÉVA data-sharing choice.

## Groq — automatic backup and Product Intelligence

Groq is the automatic backup for Cloudflare Workers AI when the Cloudflare daily allocation is exhausted or Cloudflare has a temporary capacity, network or server failure. The adult service owner must explicitly approve this backup using `GROQ_AI_FALLBACK_OWNER_APPROVED=true`; it has an AURÉVA cap of 5 requests per minute and 40 per day per running backend instance.

Groq also powers Product Intelligence:

1. Translate a short natural-language request into one proposal from a fixed allowlist of extension setting changes.
2. Explain a small, redacted technical status snapshot to help diagnose backend/database/sync/AI health.

Product Intelligence does not coach users, classify pages, build routines or infer life activities. The model cannot execute tools or make changes. The API validates a strict JSON result, and the extension independently validates and requires explicit confirmation before applying a local setting change.

The extension never stores either provider's API keys. The adult Customer/account owner administers the provider accounts and remains responsible for applicable privacy and legal obligations. End-user installations are not required to sign in to provider dashboards. Every hosted-AI request still requires current AURÉVA consent and authenticated installation access.

When `GROQ_AI_API_KEY` is absent, the backend reuses `GROQ_PRODUCT_API_KEY`. That means the automatic backup and Product Intelligence share the same Groq account and provider-level usage allowance.

## Ollama — optional local or legacy provider

Ollama remains supported by the backend for local development and the legacy hosted `AI_PROVIDER=cloud` mode. The public deployment should use Cloudflare-first routing rather than the paid `gemma4:31b` cloud model.

## Gemini — visual intelligence

Gemini remains a separate explicit image workflow for description, chart/diagram explanation and accessibility descriptions. No automatic/background image uploads. This all-ages deployment keeps Gemini disabled; an adult-only allowlist may be used only in a separate deployment that is independently confirmed to be permitted by Google. A self-declared age checkbox does not override application eligibility restrictions.

## Verification

A `/health` response proves service/configuration status only. Provider-route tests use mocked responses and do not prove real model quality, live API access, model availability, quota, latency or account eligibility. Run a real provider test from an authenticated installation with current AURÉVA consent after the adult service owner has configured the service.
