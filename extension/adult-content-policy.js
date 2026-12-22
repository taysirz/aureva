// AURÉVA inherited core 4.0 — conservative adult-content provenance policy.
// Only explicit adult labels/ratings are considered; generic ratings such as PG-13, R or Teen
// are intentionally not treated as proof that a specific item is adult content.
(() => {
  'use strict';
  const LABEL = /^(?:nsfw|18\+|r18\+?|mature|mature content|adult|adult content|sensitive content|explicit content|age restricted|age-restricted|rated r|tv-ma|rta-5042-1996-1400-1577-rta|contains mature content|contains adult content)$/i;
  const normalize = value => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const isExplicitAdultLabel = value => LABEL.test(normalize(value));
  globalThis.AUREVAAdultContentPolicy = Object.freeze({ normalize, isExplicitAdultLabel });
})();
