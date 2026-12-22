// AURÉVA inherited core: conservative local-only detector for explicit AI-generated disclosure.
// It never sends text to a model and deliberately does not infer authorship from writing style.
(() => {
  const EXACT_LABEL = /^(?:ai[\s-]?generated(?:\s+(?:image|video|audio|artwork|photo|media|content|text))?|generated\s+(?:with|by)\s+ai|made\s+with\s+ai|created\s+(?:with|by)\s+ai|synthetic\s+(?:media|image|video|audio)|(?:made|created|generated)\s+(?:with|by)\s+(?:midjourney|dall[·-]?e|stable\s+diffusion|adobe\s+firefly|runway|sora|ideogram|leonardo))$/i;
  const EXCLUDED_ANCESTORS = 'nav,header,footer,[role="navigation"],[role="log"],[role="textbox"],form,[contenteditable="true"],[class*="chat" i],[id*="chat" i],[class*="message" i],[id*="message" i]';
  const STRUCTURED_SELECTOR = '[data-ai-generated], [data-ai-content], [data-generated-by], [data-content-origin], [data-ai-origin], [data-iptc-digital-source-type], [data-digital-source-type], [itemprop="digitalSourceType"], [class*="ai-generated" i], [id*="ai-generated" i], [data-testid*="ai-generated" i]';
  const LABEL_SELECTOR = 'span,small,strong,em,figcaption,[role="img"],[aria-label],[title],[class*="badge" i],[class*="label" i]';
  const normalize = value => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  function visible(node, doc) {
    if (!node || node.hidden || node.getAttribute?.('aria-hidden') === 'true') return false;
    // Explicit provenance metadata lives in <head> and has no visible client rect.
    // Treat only well-known IPTC/schema metadata elements as readable evidence.
    const metadata = node.matches?.('meta[itemprop="digitalSourceType"],meta[name="digital-source-type" i],meta[property="iptc:digitalSourceType" i]');
    if (metadata) return true;
    if (node.closest?.(EXCLUDED_ANCESTORS)) return false;
    const style = doc.defaultView?.getComputedStyle?.(node);
    if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) return false;
    if (typeof node.getClientRects === 'function' && node.getClientRects().length === 0) return false;
    return true;
  }
  function nodeSignalsDisclosure(node) {
    const dataAiGenerated = normalize(node.getAttribute?.('data-ai-generated')).toLowerCase();
    const dataAiContent = normalize(node.getAttribute?.('data-ai-content')).toLowerCase();
    const generatedBy = normalize(node.getAttribute?.('data-generated-by')).toLowerCase();
    const contentOrigin = normalize(node.getAttribute?.('data-content-origin')).toLowerCase();
    const aiOrigin = normalize(node.getAttribute?.('data-ai-origin')).toLowerCase();
    const iptcSource = normalize(node.getAttribute?.('data-iptc-digital-source-type') || node.getAttribute?.('data-digital-source-type') || node.getAttribute?.('content')).toLowerCase();
    if (node.hasAttribute?.('data-ai-generated') && !['false', '0', 'no', 'none'].includes(dataAiGenerated)) return true;
    if (['true', '1', 'yes'].includes(dataAiContent)) return true;
    const knownGenerator = /^(?:openai|dall[·-]?e|midjourney|stable diffusion|adobe firefly|runway|sora|ideogram|leonardo)$/i.test(generatedBy);
    if (['ai', 'artificial intelligence'].includes(generatedBy) || knownGenerator || ['ai', 'artificial intelligence', 'ai-generated', 'generated-by-ai'].includes(contentOrigin)) return true;
    if (['generated', 'ai-generated', 'synthetic', 'trainedalgorithmicmedia'].includes(aiOrigin)) return true;
    // IPTC Digital Source Type's trainedAlgorithmicMedia value is a positive provenance marker.
    // Do not treat generic editing/enhancement or an unknown C2PA tool name as proof.
    if (/trainedalgorithmicmedia(?:\/|$)/i.test(iptcSource.replace(/\s+/g, ''))) return true;
    const structuralMarker = `${node.className?.baseVal || node.className || ''} ${node.id || ''} ${node.getAttribute?.('data-testid') || ''}`;
    if (/\bai[-_ ]generated(?:[-_ ](?:label|badge|content|image|media))?\b/i.test(String(structuralMarker))) return true;
    const labels = [node.getAttribute?.('aria-label'), node.getAttribute?.('title'), node.innerText, node.textContent];
    return labels.some(rawLabel => { const label = normalize(rawLabel); return Boolean(label && EXACT_LABEL.test(label)); });
  }
  function findExplicitAiDisclosures(doc = globalThis.document, maxResults = 20) {
    if (!doc?.querySelectorAll) return [];
    const matches = [], seen = new Set();
    for (const selector of [STRUCTURED_SELECTOR, LABEL_SELECTOR]) {
      let nodes;
      try { nodes = Array.from(doc.querySelectorAll(selector)).slice(0, 350); }
      catch { continue; }
      for (const node of nodes) {
        if (seen.has(node)) continue;
        seen.add(node);
        if (visible(node, doc) && nodeSignalsDisclosure(node)) matches.push(node);
        if (matches.length >= Math.max(1, Math.min(50, Number(maxResults) || 20))) return matches;
      }
    }
    return matches;
  }
  function detectExplicitAiDisclosure(doc = globalThis.document) {
    return findExplicitAiDisclosures(doc, 1).length > 0;
  }
  globalThis.AUREVALocalAiDisclosureDetector = Object.freeze({ detectExplicitAiDisclosure, findExplicitAiDisclosures });
})();
