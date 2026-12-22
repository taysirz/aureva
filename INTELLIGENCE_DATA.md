# AURÉVA Intelligence — data contract

## Purpose

Intelligence Research is intended to help AURÉVA understand broad digital-usage patterns and improve AURÉVA's own features. It is not an advertising or data-broker product. Data is not sold or licensed to unrelated organisations for their independent use.

## Current source capability

The source includes an optional research preference and event ingestion path. It is disabled by default and accepts self-attested adult age bands only. Self-attestation is not age verification. No under-18 research is enabled in this build.

## Event scope

Permitted event fields are limited to:

- Website hostname (not the full URL or path).
- Date bucket.
- Active foreground seconds.
- Broad browsing category.
- Coarse website purpose.
- Age band only where separately supplied under the supported adult-only flow.

The research event does not contain page text, search queries, full URLs, private messages, form contents, passwords, private notes or AI conversation content.

## Safeguards in source

- Separate research permission from account creation and progress sync.
- Research disabled by default on the backend.
- Adult-only self-attestation gate.
- Known sensitive-domain exclusions (heuristic and not exhaustive).
- Session-only extension retry queue.
- Encrypted hostnames and pseudonymous keys on the server.
- Duplicate-receipt protection and bounded event/rate limits.
- 30-day contribution retention and bounded reporting window.
- Minimum group-size suppression (default 10).
- Aggregate reporting only; no per-user timelines in the owner report.
- Withdrawal prevents future uploads and removes live contribution rows.

## Limits and release conditions

This is a source implementation, not a legal approval. Before enabling research, review launch-market laws, age controls, consent language, purposes, retention, data-subject rights, processor contracts and security with qualified advisers. Do not infer age from browsing behaviour. Do not promise that sensitive-domain detection is perfect.

Hosting, email and enabled AI services may process data needed to provide their service. The relevant disclosures must identify their role accurately. AURÉVA's internal-use policy does not mean data never reaches infrastructure processors.
