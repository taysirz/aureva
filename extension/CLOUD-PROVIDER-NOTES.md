# AURÉVA — provider responsibilities

Retained for reference. This describes the inherited provider routes, not a new AURÉVA visual-classification system.

The providers have separate jobs. Do not change one provider to take over another provider's workload.

## Ollama — user and browsing intelligence

Ollama owns existing page understanding/classification, Coach, personal routine planning and proactive behaviour interpretation. The generic hosted AI route is pinned to Ollama in 4.2.3. The extension never stores an Ollama key.

## Groq — Product Intelligence

Groq owns two new product-operation tasks only:

1. Translate a short natural-language request into one proposal from a fixed allowlist of extension setting changes.
2. Explain a small, redacted technical status snapshot to help diagnose backend/database/sync/AI health.

It does not coach users, classify pages, build routines or infer life activities. The model cannot execute tools or make changes. The API validates a strict JSON result, and the extension independently validates and requires explicit confirmation before applying a local setting change.

The extension sends only the command text typed on the Product Intelligence page, or the redacted diagnostic schema. It does not send browsing history, page text, URLs, user notes, raw logs, credentials or private messages.

The adult Customer/account owner must enable `AUREVA_PRODUCT_INTELLIGENCE_ENABLED`, keep the key in the private server environment, and set the account-owner approval flag. End-user installations do not need an 18+ allowlist. Every request still requires an authenticated installation and current AURÉVA consent. The Customer remains responsible for applicable privacy and legal obligations for younger end users. The default is disabled. A Groq account key must never be put in extension JS or the repository.

## Gemini — visual intelligence

Gemini remains a separate explicit image workflow for description, chart/diagram explanation and accessibility descriptions. No automatic/background image uploads. This all-ages deployment keeps Gemini disabled; an adult-only allowlist may be used only in a separate deployment that is independently confirmed to be permitted by Google. A self-declared age checkbox does not override application eligibility restrictions.

## Verification

A `/health` response proves service/configuration status only. Groq and Gemini backend route tests use mocked responses and do not prove real model quality, live API access, model availability, quota, latency or account eligibility. Run a real provider test from an authenticated installation with current AURÉVA consent after the adult Customer/account owner has configured the service.
