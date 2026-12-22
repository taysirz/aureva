# AURÉVA — local visual safety engine specification

**Status:** Engineering specification; not yet implemented or bundled as a working classifier.

## Product objective

AURÉVA should automatically recognise unsuitable visible content and take the least intrusive effective action. Users should not need to create a list of every inappropriate word, image type or website.

The system should be context-aware and local-first. It should not upload screenshots, raw page images, private messages, passwords, form fields or other private input content for background classification.

## Detection pipeline

1. **Observe eligible visual elements.** Identify visible image and media elements in the ordinary page content area. Ignore hidden or off-screen elements until they become visible.
2. **Apply cheap local signals first.** Use existing domain rules, image metadata and explicit mature labels to decide whether a visual model call is needed.
3. **Run local image classification.** Use a packaged, locally executing model for eligible image thumbnails and media. Do not download executable code at runtime from a remote server.
4. **Add page context.** Combine model output with surrounding visible headings/captions, page context, site-level policy and user-selected settings. Do not infer intent from a single image alone.
5. **Choose an action.** Blur or hide an individual asset first. Escalate to a page warning or site block only when independent evidence supports that stronger action.
6. **Record a minimal local event.** Record category, confidence band, action and user correction locally. Do not keep image bytes or screenshots in the event history.
7. **Recheck changing content.** Use mutation observation and intersection/visibility checks with debouncing and a bounded queue so infinite-scroll feeds do not create unbounded inference work.

## Proposed content categories

Keep categories independently configurable and independently measured:

- Explicit/adult visual material.
- Non-explicit suggestive material.
- Graphic violence or injury imagery.
- Other unsuitable material covered by separately evaluated classifiers and policy rules.

Do not assume a model trained for adult-image categories can detect violence, self-harm, dangerous instructions, hate or every other safety category. Each category needs its own tested detection coverage and policy.

## Action policy

| Evidence | Default action |
|---|---|
| High-confidence unsuitable individual image | Blur or cover that asset |
| Several high-confidence items in one feed/page | Offer or apply a page-level interruption according to the selected protection mode |
| A domain on the maintained blocked-domain list | Block navigation using the deterministic domain rule |
| A clearly unsuitable page with multiple independent signals | Block the page, with an explanation and recovery route |
| Low confidence, conflicting context or legitimate educational/news use | Do not automatically block the entire site; use a less intrusive prompt or no action |

A single image must not silently add a domain to a permanent blocklist. AI predictions must not override explicit allowlists, system pages, or the user's defined protection policy.

## Privacy and browser boundaries

- Run visual inference in the browser/device when feasible.
- Package model runtime code with the extension. Treat model weights as data assets; no remotely fetched JavaScript or executable code.
- Do not inspect typed form fields, passwords, private-message bodies, private documents or hidden DOM text.
- Do not capture or upload full screenshots for background moderation.
- Do not send visual content to Gemini or another cloud model automatically.
- Keep a clear disable/pause control and a local record of why content was covered.

## Model candidate assessment

NSFWJS is a possible *candidate for the first adult-image category only*. Its documented output classes are Drawing, Hentai, Neutral, Porn and Sexy, and it can run image classification client-side using TensorFlow.js. It does not provide complete page-context understanding and is not a general harmful-content model. Its upstream accuracy statements are claims from the project, not independently established AURÉVA benchmarks. The project must not publish a percentage rating until representative evaluation is completed.

Before choosing it, compare model size, browser performance, memory use on low-spec devices, false positives/negatives, licence, maintenance and its ability to operate fully from packaged assets. The candidate and exact version must be pinned and tested before distribution.

## Performance requirements

- Only consider elements that are visible or about to become visible.
- Debounce DOM mutation events and deduplicate identical image sources within a page session.
- Bound concurrent inference and cancel stale work when a tab navigates away.
- Avoid repeated classification of unchanged images.
- Keep regular browsing usable when the model is unavailable; deterministic blocking and existing core features must continue.
- Provide an explicit status when the visual model is not installed, unavailable, or disabled.

## Acceptance tests

A release is not complete until it is tested against a locally held and appropriately licensed evaluation corpus containing:

- Clear positive and clear negative image examples.
- Educational, medical, art, news and other legitimate contextual examples.
- Cropped, low-resolution, heavily compressed and ambiguous images.
- Mixed pages where only one card/image is unsuitable.
- Infinite scroll, lazy loading, image replacement and single-page-app navigation.
- False-positive correction and false-negative reporting flows.
- Low-memory and slow-device performance tests.

Report per-category precision/recall and false-positive/false-negative counts on the actual evaluation set. Do not claim 100% detection or universal website coverage.
