// AURÉVA: local page classifier + persistent draggable mini-widget.
// Only numeric scores/category are sent to the extension worker. Raw page text, forms,
// messages and input values are never sent or stored.
(() => {
  if (window.top !== window || document.getElementById('aureva-floating-widget')) return;

  const newVisitId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  let visitId = newVisitId();
  const hostname = location.hostname.toLowerCase().replace(/^www\./, '');
  const classificationMetrics = { invocations: 0, mutationCallbacks: 0, pageAnalysisMessages: 0, lastScan: { nodesInspected: 0, charactersProcessed: 0, durationMs: 0 } };
  if (window.__AUREVA_CLASSIFIER_PERF_TEST__ === true) {
    window.__AUREVA_CLASSIFIER_PERF_METRICS__ = () => ({ ...classificationMetrics, lastScan: { ...classificationMetrics.lastScan } });
  }
  const sendRuntimeMessage = (message) => {
    try {
      if (message?.type === 'AUREVA_PAGE_ANALYSIS') classificationMetrics.pageAnalysisMessages += 1;
      const pending = chrome.runtime.sendMessage(message);
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    } catch {}
  };
  const POSITIVE = [
    /\b(lesson|lecture|course|tutorial|study guide|learn|learning|practice problem|homework|assignment|schoolwork|exam prep|revision|textbook|syllabus|classroom|curriculum|educational|academic|research paper|journal article|university|scholarship)\b/gi,
    /\b(documentation|api reference|developer guide|technical reference|code example|programming|algorithm|syntax|debugging|source code|repository|manual|how[- ]to guide|step[- ]by[- ]step|explained|definition|dictionary|encyclopedia|formula|worked example)\b/gi,
    /\b(mathematics|algebra|geometry|biology|chemistry|physics|history|geography|economics|grammar|language learning|flashcards|quiz|question bank|course notes|lecture notes)\b/gi,
    /\b(calendar|task list|project plan|spreadsheet|word processor|notes workspace|writing editor|research tool|reference library|official documentation)\b/gi
  ];
  const NEGATIVE = [
    /\b(for you|fyp|reels?|shorts?|endless feed|infinite scroll|trending now|viral|memes?|pranks?|reaction videos?|watch next|recommended videos?|autoplay|swipe up|doomscroll|scrolling feed)\b/gi,
    /\b(gossip|celebrity news|drama|fan edits?|livestream|live stream|funny clips?|compilation|binge|entertainment only|gameplay|mobile game|casino|loot box)\b/gi,
    /\b(like and follow|follow for more|subscribe for more|new posts|suggested posts|stories|trending audio|popular creators|watch more|next episode)\b/gi
  ];

  function countMatches(text, patterns) {
    let score = 0;
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      const matches = text.match(pattern);
      score += Math.min(5, matches ? matches.length : 0);
    }
    return Math.min(24, score);
  }
  const EXCLUDED_CONTENT_SELECTOR = 'input,textarea,select,button,form,nav,header,footer,aside,[role="navigation"],[role="log"],[role="textbox"],[contenteditable="true"],[class*="chat" i],[id*="chat" i],[class*="message" i],[id*="message" i],[aria-label*="message" i],script,style,noscript';
  const MAX_SCAN_NODES = 6000;
  const MAX_SCAN_TAIL_NODES = 1200;
  const MAX_CONTENT_TEXT_CHARS = 4500;
  function findContentRoot() {
    return document.querySelector('article') || document.querySelector('main,[role="main"]') || null;
  }
  function findObservationRoot() {
    const root = findContentRoot() || document.body || document.documentElement;
    return root?.closest('main,[role="main"]') || root;
  }
  function isExcludedContentNode(node) {
    if (!node) return false;
    const element = node.nodeType === 1 ? node : node.parentElement;
    if (!element) return false;
    if (element.id === 'aureva-floating-widget' || element.id === 'aureva-focus-toast') return true;
    try { return Boolean(element.closest(EXCLUDED_CONTENT_SELECTOR)); } catch { return false; }
  }
  function scanPageSnapshot() {
    const startedAt = performance.now();
    const contentRoot = findContentRoot();
    const scanRoot = document.body || document.documentElement || contentRoot;
    const counts = { codeBlocks: 0, articleCount: 0, headings: 0, videos: 0, feedSignals: 0, links: 0, qnaEvidence: 0, editorSurface: false, menuBar: false };
    const headingParts = [], headingLengths = new Map(), contentParts = [], visited = new Set();
    let headingChars = 0, contentChars = 0, headContentChars = 0, tailContentChars = 0, nodesInspected = 0, headNodes = 0, tailNodes = 0;
    const headingSelector = 'h1,h2,h3,[role="heading"]';
    const structuralSelectors = {
      codeBlocks: 'pre code,pre,[class*="code-block" i]',
      articleCount: 'article',
      headings: headingSelector,
      videos: 'video',
      feedSignals: '[class*="feed" i],[id*="feed" i],[class*="reel" i],[class*="shorts" i],[class*="timeline" i],[data-testid*="feed" i],[class*="recommended-video" i]',
      links: 'a[href]',
      qnaEvidence: '[itemtype*="Question" i],[itemtype*="Answer" i],[class*="accepted-answer" i],[data-testid*="accepted-answer" i]',
      editorSurface: '[contenteditable="true"],[role="textbox"],[class*="editor" i],[class*="document-canvas" i],[class*="notebook" i]',
      menuBar: '[role="menubar"],[class*="menubar" i],[class*="toolbar" i]'
    };
    const maxCount = { codeBlocks:100, articleCount:1, headings:100, videos:100, feedSignals:100, links:81, qnaEvidence:100 };
    const isContentText = node => Boolean(contentRoot && (node === contentRoot || contentRoot.contains(node)));
    const acceptNode = () => NodeFilter.FILTER_ACCEPT;
    const addHeadingText = (heading, value, reverse) => {
      if (!heading || headingChars >= 3500) return;
      const current = headingLengths.get(heading) || { length: 0, text: '' };
      const directionLimit = reverse ? 1000 : 2500;
      const directionUsed = reverse ? current.tailLength || 0 : current.headLength || 0;
      const addition = value.slice(0, Math.min(180 - current.length, directionLimit - directionUsed, 3500 - headingChars));
      if (!addition) return;
      current.length += addition.length;
      if (reverse) current.tailLength = directionUsed + addition.length;
      else current.headLength = directionUsed + addition.length;
      current.text += addition;
      headingLengths.set(heading, current);
      if (current.length === addition.length) headingParts.push(current);
      headingChars += addition.length;
    };
    const visit = (node, reverse) => {
      if (visited.has(node)) return;
      visited.add(node);
      if (isExcludedContentNode(node)) return;
      if (node.nodeType === 1) {
        for (const [key, selector] of Object.entries(structuralSelectors)) {
          if (counts[key] === true || (maxCount[key] && counts[key] >= maxCount[key])) continue;
          let matches = false;
          try { matches = node.matches(selector); } catch {}
          if (matches) counts[key] = key === 'editorSurface' || key === 'menuBar' ? true : counts[key] + 1;
        }
        return;
      }
      if (node.nodeType !== 3) return;
      const value = String(node.nodeValue || '');
      const heading = node.parentElement?.closest(headingSelector);
      if (heading) addHeadingText(heading, value, reverse);
      if (!isContentText(node)) return;
      const directionLimit = reverse ? 1500 : 3000;
      const directionUsed = reverse ? tailContentChars : headContentChars;
      const addition = value.slice(0, Math.max(0, Math.min(MAX_CONTENT_TEXT_CHARS - contentChars, directionLimit - directionUsed)));
      if (addition) {
        contentParts.push(addition);
        contentChars += addition.length;
        if (reverse) tailContentChars += addition.length;
        else headContentChars += addition.length;
      }
    };
    const walk = (reverse, limit) => {
      if (!scanRoot) return 0;
      const walker = document.createTreeWalker(scanRoot, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode });
      if (reverse) {
        let last = scanRoot.lastChild || scanRoot;
        while (last?.lastChild) last = last.lastChild;
        walker.currentNode = last;
      }
      let walked = 0, node;
      while (walked < limit && (node = reverse ? walker.previousNode() : walker.nextNode())) {
        walked += 1;
        nodesInspected += 1;
        visit(node, reverse);
      }
      return walked;
    };
    headNodes = walk(false, MAX_SCAN_NODES);
    if (headNodes >= MAX_SCAN_NODES) tailNodes = walk(true, MAX_SCAN_TAIL_NODES);

    const parts = [String(document.title || '').slice(0, 500)];
    for (const selector of ['meta[name="description"]', 'meta[property="og:title"]', 'meta[property="og:description"]']) {
      const node = document.querySelector(selector);
      if (node?.content) parts.push(String(node.content).slice(0, 500));
    }
    parts.push(headingParts.map(part => part.text).join(' '));
    parts.push(contentParts.join(' '));
    const text = parts.join(' ').toLowerCase().replace(/\s+/g, ' ').slice(0, 8000);
    classificationMetrics.lastScan = {
      nodesInspected,
      charactersProcessed: Math.min(8000, contentChars + headingChars + Math.min(500, String(document.title || '').length)),
      durationMs: Math.max(0, performance.now() - startedAt),
      headNodes,
      tailNodes
    };
    return { text, ...counts };
  }
  function classifyPage() {
    const snapshot = scanPageSnapshot();
    const text = snapshot.text;
    classificationMetrics.invocations += 1;
    const title = `${document.title || ''} ${location.pathname}`.toLowerCase();
    let productive = countMatches(text, POSITIVE) + Math.min(5, countMatches(title, POSITIVE));
    let distracting = countMatches(text, NEGATIVE) + Math.min(5, countMatches(title, NEGATIVE));

    // Structural evidence supplements language, so a useful page is not missed just because
    // it has little prose. This is feature scoring, not a fixed list of a few websites.
    const codeBlocks = snapshot.codeBlocks;
    const articleCount = snapshot.articleCount;
    const meaningfulHeadings = snapshot.headings;
    const videoCount = snapshot.videos;
    const feedSignals = snapshot.feedSignals;
    const links = snapshot.links;
    if (codeBlocks >= 2) productive += 2;
    if (articleCount > 0 && meaningfulHeadings >= 3) productive += 1;
    const editorSurface = snapshot.editorSurface;
    const menuBar = snapshot.menuBar;
    if (editorSurface && menuBar && !/comment|reply|message|chat|post/i.test(title)) productive += 2;
    if (/\/docs?\/|\/reference\/|\/learn\/|\/lesson\/|\/course\/|\/tutorial\/|\/document\/|\/spreadsheets?\/|\/presentation\/|\/notebook\/|\/editor\//i.test(location.pathname)) productive += 2;
    if (/\/reels?\/|\/shorts?\/|\/for-you\/|\/trending\//i.test(location.pathname)) distracting += 4;
    if (feedSignals >= 2) distracting += 2;
    if (videoCount >= 4 && (distracting > 0 || /feed|watch|video|shorts|reels/i.test(title))) distracting += 2;
    const qnaEvidence = snapshot.qnaEvidence;
    if (qnaEvidence > 0 || /accepted answer|worked solution|troubleshooting steps|step-by-step solution/i.test(text)) productive += 2;
    if (links > 80 && feedSignals > 0) distracting += 1;

    let category = 'neutral', confidence = 0.35;
    const difference = Math.abs(productive - distracting);
    if (productive >= 2 && productive - distracting >= 2) {
      category = 'productive';
      confidence = Math.min(0.96, 0.57 + Math.min(0.28, (productive - distracting) * 0.035) + (productive >= 7 ? 0.08 : 0));
    } else if (distracting >= 2 && distracting - productive >= 2) {
      category = 'distracting';
      confidence = Math.min(0.96, 0.57 + Math.min(0.28, (distracting - productive) * 0.035) + (distracting >= 7 ? 0.08 : 0));
    } else if (productive > 0 || distracting > 0) {
      confidence = Math.min(0.54, 0.3 + difference * 0.025);
    }
    // Share only coarse, local-derived page shape with the worker. No page text, URL path,
    // title, domain or input content is added to the AI snapshot from this feature vector.
    let pageKind = 'general';
    const pathname = location.pathname.toLowerCase();
    if (/\/(shorts?|reels?|for-you|trending)(\/|$)/i.test(pathname) || (/shorts|reels|fyp|infinite scroll/i.test(title) && feedSignals > 0)) pageKind = 'short_video';
    else if (feedSignals >= 2 && distracting >= productive) pageKind = 'social_feed';
    else if (editorSurface && menuBar && !/comment|reply|message|chat|post/i.test(title)) pageKind = 'editor';
    else if (codeBlocks >= 2) pageKind = 'technical_reference';
    else if (qnaEvidence > 0 || /\b(question|answer|forum|discussion|community thread)\b/i.test(title)) pageKind = 'forum';
    else if (/\b(search results|search results for)\b/i.test(title) || /\/(search|results)(\/|$)/i.test(pathname)) pageKind = 'search_results';
    else if (/\b(lesson|course|tutorial|practice|quiz|homework|study guide|lecture)\b/i.test(title)) pageKind = 'lesson';
    else if (/\b(documentation|reference|api docs|manual|encyclopedia|dictionary)\b/i.test(title) || /\/(docs?|reference|manual)(\/|$)/i.test(pathname)) pageKind = 'reference';
    else if (videoCount > 0 || /\b(video|watch|player|stream)\b/i.test(title)) pageKind = 'video';
    else if (editorSurface || /\b(document|spreadsheet|presentation|notebook)\b/i.test(title)) pageKind = 'document';
    else if (articleCount > 0 && meaningfulHeadings >= 2) pageKind = 'article';
    else if (menuBar || /\b(calendar|tasks|dashboard|workspace|project)\b/i.test(title)) pageKind = 'productivity_tool';
    const pageFeatures = {
      productiveScore: Math.min(100, productive), distractingScore: Math.min(100, distracting),
      headings: Math.min(100, meaningfulHeadings), codeBlocks: Math.min(100, codeBlocks),
      videos: Math.min(100, videoCount), feedSignals: Math.min(100, feedSignals),
      editorSurface: Boolean(editorSurface), questionAnswerEvidence: Math.min(100, qnaEvidence)
    };
    // Produce coarse labels locally so the AI can reason about likely task context without
    // sending title, URL, page text, messages, or input content. These remain weak hints.
    const localEvidence = `${title} ${text.slice(0, 4200)}`;
    const topicRules = [
      ['learning', /\b(study|studying|lesson|course|textbook|lecture|homework|exam|quiz|practice question|flashcard)\b/i],
      ['reference', /\b(documentation|reference|manual|encyclopedia|dictionary|worked solution|research paper|citation|source material)\b/i],
      ['coding', /\b(programming|javascript|typescript|python|debugging|code editor|terminal|git repository|api endpoint|stack trace)\b/i],
      ['writing', /\b(essay|draft|write|writing|proofread|document editor|report|outline|article editor)\b/i],
      ['productivity', /\b(calendar|task list|project board|kanban|spreadsheet|workspace|schedule|to-do)\b/i],
      ['social', /\b(friends|social feed|comments|group conversation|community post|direct message|timeline)\b/i],
      ['short_video', /\b(shorts|reels|tiktok|fyp|short-form video|infinite scroll)\b/i],
      ['entertainment', /\b(streaming|watch episode|movie|music video|playlist|tv series|entertainment)\b/i],
      ['gaming', /\b(gameplay|video game|gaming|game launcher|multiplayer|walkthrough)\b/i],
      ['shopping', /\b(product listing|shopping cart|price comparison|product review|add to cart|checkout)\b/i],
      ['news', /\b(news article|headlines|breaking news|newsroom|latest news)\b/i],
      ['creative', /\b(design canvas|drawing tool|illustration|photo editor|graphic design|creative workspace)\b/i]
    ];
    const topicHints = topicRules.filter(([, pattern]) => pattern.test(localEvidence)).map(([topic]) => topic).slice(0, 3);
    return { category, confidence, productiveScore: Math.min(100, productive), distractingScore: Math.min(100, distracting), pageKind, pageFeatures, topicHints };
  }

  let localAIReviewRequested = false;
  let localAIReviewInFlight = false;
  let lastLocalAISettingCheckAt = 0;
  function safeLocalAIPageContext() {
    const title = String(document.title || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140);
    const excluded = 'nav,header,footer,aside,[role="navigation"],[role="log"],[role="textbox"],[contenteditable="true"],form,input,textarea,select,button,[class*="chat" i],[id*="chat" i],[class*="message" i],[id*="message" i],[aria-label*="message" i]';
    const headings = [];
    for (const node of document.querySelectorAll('h1,h2,h3,[role="heading"]')) {
      if (node.closest(excluded)) continue;
      const value = String(node.innerText || node.textContent || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
      if (value && !headings.includes(value)) headings.push(value);
      if (headings.length >= 10) break;
    }
    const rootNode = document.querySelector('article') || document.querySelector('main,[role="main"]');
    let excerpt = '';
    if (rootNode && !rootNode.closest('[role="log"],[role="textbox"],[contenteditable="true"],[class*="chat" i],[id*="chat" i],[class*="message" i],[id*="message" i]')) {
      const clone = rootNode.cloneNode(true);
      try { clone.querySelectorAll(excluded).forEach(node => node.remove()); } catch {}
      excerpt = String(clone.innerText || clone.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 1400);
    }
    return { title, headings, excerpt };
  }
  async function reviewUncertainPageWithLocalAI(result) {
    const scoreGap = Math.abs(Number(result.productiveScore || 0) - Number(result.distractingScore || 0));
    // The heuristic remains the instant first-pass. Once the user enables optional page guidance,
    // local Qwen reviews every eligible, visible page once per visit—even confident rules can be wrong.
    // This is local-only, bounded, rate-limited in the worker, and never grants direct block/point authority.
    if (localAIReviewRequested || localAIReviewInFlight || document.visibilityState === 'hidden') return;
    if (Date.now() - lastLocalAISettingCheckAt < 60 * 1000) return;
    lastLocalAISettingCheckAt = Date.now();
    localAIReviewInFlight = true;
    try {
      const setting = await chrome.runtime.sendMessage({ type: 'AUREVA_GET_LOCAL_PAGE_AI_ENABLED' });
      if (!setting?.enabled) return;
      const context = safeLocalAIPageContext();
      if (!context.title && !context.headings.length && !context.excerpt) return;
      localAIReviewRequested = true;
      const reviewResult = await chrome.runtime.sendMessage({
        type: 'AUREVA_AI_CLASSIFY_PAGE', visitId,
        title: context.title, headings: context.headings, excerpt: context.excerpt,
        baselineCategory: result.category, baselineConfidence: result.confidence,
        features: result.pageFeatures
      });
      if (reviewResult?.ok === false && reviewResult?.skipped !== true) localAIReviewRequested = false;
      // The worker writes only a compact classification result to local storage. Its onChanged
      // listener refreshes this widget; the page text itself never returns to or is stored by us.
    } catch {} finally { localAIReviewInFlight = false; }
  }

  let lastSentSignature = '';
  let lastSentAt = 0;
  let lastUrl = location.href;
  let pageClassificationDirty = true;
  let cachedPageClassification = null;
  const ANALYSIS_HEARTBEAT_MS = 60 * 1000;
  function invalidatePageClassification() { pageClassificationDirty = true; }
  function syncPageLocation() {
    if (location.href === lastUrl) return false;
    lastUrl = location.href;
    lastSentSignature = '';
    lastSentAt = 0;
    visitId = newVisitId();
    invalidatePageClassification();
    if (document.visibilityState !== 'hidden') refreshContentObservers();
    return true;
  }
  function getPageClassification() {
    syncPageLocation();
    if (pageClassificationDirty || !cachedPageClassification) {
      cachedPageClassification = classifyPage();
      pageClassificationDirty = false;
    }
    return cachedPageClassification;
  }
  function analyzeAndSend() {
    if (document.visibilityState === 'hidden') return;
    try {
      const result = getPageClassification();
      const signature = `${result.category}:${result.confidence.toFixed(2)}:${result.pageKind}:${result.topicHints.join(',')}:${result.productiveScore}:${result.distractingScore}:${result.pageFeatures.headings}:${result.pageFeatures.codeBlocks}:${result.pageFeatures.videos}:${result.pageFeatures.feedSignals}:${Number(result.pageFeatures.editorSurface)}:${result.pageFeatures.questionAnswerEvidence}`;
      void reviewUncertainPageWithLocalAI(result);
      const now = Date.now();
      // Refresh the timestamp periodically even on an unchanged page. This keeps the
      // worker's 30-minute freshness check alive without counting another visit.
      if (signature === lastSentSignature && lastSentSignature && now - lastSentAt < ANALYSIS_HEARTBEAT_MS) {
        renderWidgetFromCurrentState(result);
        return;
      }
      lastSentSignature = signature;
      lastSentAt = now;
      sendRuntimeMessage({ type: 'AUREVA_PAGE_ANALYSIS', domain: hostname, visitId, ...result }); // pageKind + bounded feature counts only; never raw page text.
      renderWidgetFromCurrentState(result);
    } catch (error) {
      console.debug('AURÉVA page analysis skipped:', error?.message || error);
    }
  }

  const CONTENT_ANALYSIS_DEBOUNCE_MS = 450;
  const CONTENT_ANALYSIS_MAX_WAIT_MS = 2000;
  let contentMutationObserver = null, rootReplacementObserver = null, observedContentRoot = null;
  let analysisTimer = null, analysisMaxWaitTimer = null;
  function clearScheduledContentAnalysis() {
    if (analysisTimer !== null) clearTimeout(analysisTimer);
    if (analysisMaxWaitTimer !== null) clearTimeout(analysisMaxWaitTimer);
    analysisTimer = null;
    analysisMaxWaitTimer = null;
  }
  function runScheduledContentAnalysis() {
    clearScheduledContentAnalysis();
    analyzeAndSend();
  }
  function scheduleContentAnalysis(delay = CONTENT_ANALYSIS_DEBOUNCE_MS) {
    if (document.visibilityState === 'hidden') return;
    if (analysisTimer !== null) clearTimeout(analysisTimer);
    analysisTimer = setTimeout(runScheduledContentAnalysis, Math.max(0, delay));
    if (analysisMaxWaitTimer === null) analysisMaxWaitTimer = setTimeout(runScheduledContentAnalysis, CONTENT_ANALYSIS_MAX_WAIT_MS);
  }
  function isRelevantMutationNode(node) {
    if (!node) return false;
    if (node.nodeType === 3) return Boolean(String(node.nodeValue || '').trim()) && !isExcludedContentNode(node);
    return node.nodeType === 1 && !isExcludedContentNode(node);
  }
  function handleContentMutations(records) {
    classificationMetrics.mutationCallbacks += 1;
    if (document.visibilityState === 'hidden') return;
    const changed = records.some(record => {
      if (isExcludedContentNode(record.target)) return false;
      if (record.type === 'characterData') return isRelevantMutationNode(record.target);
      return [...(record.addedNodes || []), ...(record.removedNodes || [])].some(isRelevantMutationNode);
    });
    if (!changed) return;
    invalidatePageClassification();
    scheduleContentAnalysis();
  }
  function handleRootReplacementMutations(records) {
    classificationMetrics.mutationCallbacks += 1;
    if (document.visibilityState === 'hidden') return;
    const nextRoot = findObservationRoot();
    if (nextRoot !== observedContentRoot) {
      refreshContentObservers();
      invalidatePageClassification();
      scheduleContentAnalysis();
      return;
    }
    const changed = records.some(record =>
      [...(record.addedNodes || []), ...(record.removedNodes || [])].some(isRelevantMutationNode));
    if (changed) {
      invalidatePageClassification();
      scheduleContentAnalysis();
    }
  }
  function disconnectContentObservers() {
    contentMutationObserver?.disconnect();
    rootReplacementObserver?.disconnect();
    contentMutationObserver = null;
    rootReplacementObserver = null;
    observedContentRoot = null;
  }
  function refreshContentObservers() {
    if (document.visibilityState === 'hidden') {
      disconnectContentObservers();
      return;
    }
    const nextRoot = findObservationRoot();
    if (nextRoot === observedContentRoot && contentMutationObserver) return;
    disconnectContentObservers();
    observedContentRoot = nextRoot;
    contentMutationObserver = new MutationObserver(handleContentMutations);
    contentMutationObserver.observe(observedContentRoot, { childList: true, subtree: true, characterData: true });
    const parent = observedContentRoot?.parentElement;
    if (parent) {
      rootReplacementObserver = new MutationObserver(handleRootReplacementMutations);
      rootReplacementObserver.observe(parent, { childList: true });
    }
  }
  function handlePageVisibilityChange() {
    if (document.visibilityState === 'hidden') {
      clearScheduledContentAnalysis();
      disconnectContentObservers();
      return;
    }
    refreshContentObservers();
    invalidatePageClassification();
    scheduleContentAnalysis(0);
  }
  function handlePageNavigation() {
    if (syncPageLocation()) scheduleContentAnalysis(0);
  }
  document.addEventListener('visibilitychange', handlePageVisibilityChange);
  window.addEventListener('pagehide', disconnectContentObservers);
  window.addEventListener('pageshow', handlePageVisibilityChange);
  window.addEventListener('popstate', handlePageNavigation);
  window.addEventListener('hashchange', handlePageNavigation);
  refreshContentObservers();

  const root = document.createElement('div');
  root.id = 'aureva-floating-widget';
  const shadow = root.attachShadow({ mode: 'open' });
  // Keep the floating companion consistent with the appearance chosen in the app.
  let aurevaPreference = 'light';
  const appearanceMedia = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function applyAurevaWidgetAppearance(value = aurevaPreference) {
    aurevaPreference = ['light', 'dark', 'system'].includes(value) ? value : 'light';
    const dark = aurevaPreference === 'dark' || (aurevaPreference === 'system' && Boolean(appearanceMedia?.matches));
    root.dataset.aurevaTheme = dark ? 'dark' : 'light';
  }
  try {
    chrome.storage.local.get({ aurevaTheme: 'light' }).then(settings => applyAurevaWidgetAppearance(settings.aurevaTheme));
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.aurevaTheme) applyAurevaWidgetAppearance(changes.aurevaTheme.newValue);
    });
    appearanceMedia?.addEventListener?.('change', () => {
      if (aurevaPreference === 'system') applyAurevaWidgetAppearance('system');
    });
  } catch (error) {
    console.debug('AURÉVA widget appearance could not be synchronised:', error?.message || error);
    applyAurevaWidgetAppearance('light');
  }
  shadow.innerHTML = `<div class="aureva-head" id="aureva-drag-handle" title="Drag to move the AURÉVA widget"><span>AURÉVA <small>↕ move</small></span><button id="aureva-min" type="button" aria-label="Minimize widget">−</button></div>
  <nav class="aureva-tabs" aria-label="Quick AURÉVA controls"><button class="active" data-aureva-view="grow" type="button">Grow</button><button data-aureva-view="focus" type="button">Focus</button><button data-aureva-view="coach" type="button">Coach</button><button data-aureva-view="more" type="button">More</button></nav>
  <section class="aureva-pane active" data-aureva-pane="grow"><div class="aureva-main"><div class="aureva-plant-wrap"><span class="aureva-glint">✦</span><div id="aureva-plant">🌱</div><span class="aureva-glint second">✧</span></div><div class="aureva-info"><b id="aureva-stage">Seedling</b><div class="aureva-point-line"><strong id="aureva-points">0 pts</strong><span id="aureva-today">+0 today</span></div><div id="aureva-days">0 / 7 growth days</div><div class="aureva-track"><div id="aureva-progress"></div></div><div id="aureva-detection">Reading this page…</div></div></div><div class="aureva-classify"><button data-aureva-category="productive" type="button">Useful</button><button data-aureva-category="distracting" type="button">Distracting</button><button data-aureva-category="automatic" type="button">Auto</button></div><details class="aureva-checkins"><summary>🌱 Care &amp; daily goals</summary><div id="aureva-objectives"></div></details></section>
  <section class="aureva-pane" data-aureva-pane="focus"><div class="aureva-pane-title">☘ Focus mode</div><p class="aureva-subcopy" id="aureva-focus-summary">Choose a session length; points pause while Focus is active.</p><div class="aureva-durations"><button data-aureva-duration="25" type="button">25m</button><button class="selected" data-aureva-duration="50" type="button">50m</button><button data-aureva-duration="90" type="button">90m</button></div><button id="aureva-focus" type="button" class="aureva-primary">Start strict Focus · 50m</button></section>
  <section class="aureva-pane" data-aureva-pane="coach"><div class="aureva-pane-title">✦ Your guide</div><b id="aureva-ai-status">Guidance is off</b><p id="aureva-ai-suggestion" class="aureva-subcopy">Enable guidance from the Coach section in the app.</p><button id="aureva-coach" type="button" class="aureva-primary">Get guidance</button><div class="aureva-feedback"><button id="aureva-ai-helpful" type="button">Helpful</button><button id="aureva-ai-notnow" type="button">Not now</button></div></section>
  <section class="aureva-pane" data-aureva-pane="more"><div class="aureva-pane-title">More controls</div><p class="aureva-subcopy">Use the mini-app for everyday controls or open the detailed website for advanced settings and insights.</p><button id="aureva-open" type="button" class="aureva-primary">Open mini-app ↗</button><button id="aureva-dashboard" type="button" class="aureva-secondary">Full dashboard website ↗</button><button id="aureva-allow-focus" type="button" class="aureva-secondary">Allow this site in Focus</button></section>
  <div id="aureva-msg" role="status" aria-live="polite"></div>`;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = chrome.runtime.getURL('widget.css');
  shadow.prepend(css);
  (document.body || document.documentElement).append(root);
  const $ = id => shadow.querySelector('#' + id);
  // Some browser/API versions do not return a Promise from storage.set when no
  // callback is supplied. Handle both Promise-returning and callback-era behavior.
  function safeStorageSet(items) {
    try {
      const operation = chrome.storage.local.set(items);
      if (operation && typeof operation.catch === 'function') operation.catch(() => {});
    } catch (error) {
      // Widget position/minimized state is a convenience; a storage failure must not
      // stop the rest of the widget from working.
      console.debug('AURÉVA widget preference was not saved:', error?.message || error);
    }
  }
  // The button is part of the widget shadow tree, but rebuild it defensively if a site's
  // DOM behavior or a partial injection removes it before handlers are registered.
  let minimizeButton = $('aureva-min');
  if (!minimizeButton) {
    const dragHandle = $('aureva-drag-handle');
    if (dragHandle) {
      minimizeButton = document.createElement('button');
      minimizeButton.id = 'aureva-min';
      minimizeButton.type = 'button';
      minimizeButton.setAttribute('aria-label', 'Minimize widget');
      minimizeButton.textContent = '−';
      dragHandle.append(minimizeButton);
    }
  }
  let drag = null, suppressClickUntil = 0, lastCategory = 'neutral', lastConfidence = 0, activeView = 'grow', selectedDuration = 50;
  const MIN_VISIBLE = 44;
  function clampPosition(left, top) {
    const rect = root.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - Math.min(MIN_VISIBLE, rect.width));
    const maxTop = Math.max(0, window.innerHeight - Math.min(MIN_VISIBLE, rect.height));
    return { left: Math.max(-rect.width + MIN_VISIBLE, Math.min(maxLeft, left)), top: Math.max(0, Math.min(maxTop, top)) };
  }
  function setPosition(pos, persist = false) {
    if (!pos || !Number.isFinite(Number(pos.left)) || !Number.isFinite(Number(pos.top))) return;
    const bounded = clampPosition(Number(pos.left), Number(pos.top));
    root.style.left = `${bounded.left}px`; root.style.top = `${bounded.top}px`; root.style.right = 'auto'; root.style.bottom = 'auto';
    if (persist) safeStorageSet({ aurevaWidgetPosition: bounded });
  }
  function getPlantStage(s) {
    const days = Math.max(0, Number(s?.plant?.growthDays ?? s?.plant?.qualifiedDates?.length) || 0);
    if (days >= 730) return { name: 'Flourishing tree', emoji: '🌳', from: 730, next: null };
    if (days >= 365) return { name: 'Young tree', emoji: '🌲', from: 365, next: 730 };
    if (days >= 180) return { name: 'Sapling', emoji: '🪴', from: 180, next: 365 };
    if (days >= 90) return { name: 'Established plant', emoji: '🌷', from: 90, next: 180 };
    if (days >= 30) return { name: 'Growing plant', emoji: '🪴', from: 30, next: 90 };
    if (days >= 7) return { name: 'Sprout', emoji: '🌿', from: 7, next: 30 };
    return { name: 'Seedling', emoji: '🌱', from: 0, next: 7 };
  }
  function render(s, signal) {
    const points = Number(s?.plant?.growthPoints) || 0, days = Math.max(0, Number(s?.plant?.growthDays ?? s?.plant?.qualifiedDates?.length) || 0), stage = getPlantStage(s);
    $('aureva-plant').textContent = stage.emoji; $('aureva-stage').textContent = stage.name; $('aureva-points').textContent = `${points.toLocaleString()} pts`; const now = new Date(); const day = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`; const todayPoints = Math.max(0, Number(s?.browsing?.dailyBrowserPoints?.[day]) || 0); $('aureva-today').textContent = `+${todayPoints} today`;
    $('aureva-days').textContent = stage.next ? `${days} / ${stage.next} growth days` : `${days} growth days · flourishing`;
    $('aureva-progress').style.width = `${stage.next ? Math.max(0, Math.min(100, ((days - stage.from) / (stage.next - stage.from)) * 100)) : 100}%`;
    const validFocus = s?.digitalAwareness?.activeFocusSession && Date.now() < Date.parse(s.digitalAwareness.activeFocusSession.endsAt);
    $('aureva-focus').textContent = validFocus ? 'Focus locked 🔒' : `Start strict Focus · ${selectedDuration}m`;
    const inferred = signal || s?.browsing?.pageSignals?.[hostname] || s?.browsing?.tabSignals && Object.values(s.browsing.tabSignals).find(x => x?.domain === hostname);
    if (inferred && ['productive','distracting','neutral'].includes(inferred.category)) {
      lastCategory = inferred.category; lastConfidence = Number(inferred.confidence) || 0;
    }
    const correction = s?.browsing?.pageCorrections?.[hostname]; const categoryDesc = correction ? `You marked ${correction.category === 'productive' ? 'useful' : correction.category === 'distracting' ? 'distracting' : 'neutral'} · saved locally` : lastCategory === 'productive' && lastConfidence >= 0.58 ? `Detected useful · ${Math.round(lastConfidence * 100)}%` : lastCategory === 'distracting' && lastConfidence >= 0.58 ? `Detected distraction · ${Math.round(lastConfidence * 100)}%` : 'Learning this page · no guess yet';
    $('aureva-detection').textContent = validFocus ? `Focus active · points frozen. ${categoryDesc}` : categoryDesc;
    $('aureva-focus-summary').textContent = validFocus ? `Focus is active until ${new Date(s.digitalAwareness.activeFocusSession.endsAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}. Points are paused.` : 'Choose a session length; points pause while Focus is active.';
    $('aureva-focus').textContent = validFocus ? 'Focus locked 🔒' : `Start strict Focus · ${selectedDuration}m`;
    shadow.querySelectorAll('[data-aureva-duration]').forEach(btn => { btn.disabled = Boolean(validFocus); btn.classList.toggle('selected', Number(btn.dataset.aurevaDuration) === selectedDuration); });
    const brain = s.aiCompanion || {}; const latest = brain.lastDecision || (brain.history || []).slice(-1)[0];
    $('aureva-ai-status').textContent = !brain.enabled ? 'Guidance is off' : brain.lastStatus === 'thinking' ? 'Thinking…' : brain.lastError ? 'Needs attention' : 'Guidance is enabled';
    $('aureva-ai-suggestion').textContent = latest ? `${String(latest.title || latest.action || 'Latest decision')}: ${String(latest.message || 'No message').slice(0,210)}` : (brain.enabled ? 'No decision yet. Select Get guidance to make the first one.' : 'Enable guidance from the Coach section in the app.');
    const feedbackReady = Boolean(latest?.id && !latest.feedback && !latest.preview);
    $('aureva-ai-helpful').disabled = !feedbackReady; $('aureva-ai-notnow').disabled = !feedbackReady;
    const objectiveBox = $('aureva-objectives'); objectiveBox.replaceChildren();
    const labels = Array.isArray(s.profile?.dailyObjectives) && s.profile.dailyObjectives.length === 3 ? s.profile.dailyObjectives : ['Work toward your main goal for 20 minutes','Move your body or get outside','Make time for a hobby, reading, connection or rest'];
    const today = new Date(); const objectiveDay = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`; const claims=s.lifeGrowth?.objectiveCompletions?.[objectiveDay]||{};
    const types=['studying','exercise','hobby']; labels.forEach((label,i)=>{const key=`objective-${i+1}`,done=claims[key];const button=document.createElement('button');button.type='button';button.className='aureva-objective';button.dataset.objective=String(i);button.disabled=Boolean(done);const name=document.createElement('span');name.textContent=String(label||`Objective ${i+1}`).slice(0,100);const meta=document.createElement('small');meta.textContent=done?`✓ +${Number(done.points)||0}`:'Mark done';button.append(name,meta);objectiveBox.append(button);});
  }
  function setWidgetView(view) { if(!['grow','focus','coach','more'].includes(view)) return; activeView=view; shadow.querySelectorAll('[data-aureva-view]').forEach(b=>b.classList.toggle('active',b.dataset.aurevaView===view)); shadow.querySelectorAll('[data-aureva-pane]').forEach(p=>p.classList.toggle('active',p.dataset.aurevaPane===view)); }
  async function tell(message, bad=false) { $('aureva-msg').textContent=message; $('aureva-msg').style.color=bad?'#9b4430':'#3e6947'; }
  async function openFullDashboard(screen='grow') { try { const r=await chrome.runtime.sendMessage({type:'AUREVA_OPEN_DASHBOARD',screen}); tell(r?.ok?'Opened the full dashboard.':(r?.error||'Could not open the dashboard.'),!r?.ok); } catch { tell('Could not open the dashboard. Try the extension icon.',true); } }
  async function runQuickCoach() { const b=$('aureva-coach');b.disabled=true;try{const r=await chrome.runtime.sendMessage({type:'AUREVA_AGENT_RUN_NOW'});if(!r?.ok)throw new Error(r?.error||'AI could not run. Check Coach setup in the mini-app.');tell('AI decision saved. Review the suggestion here or its in-page card.');const {aurevaState}=await chrome.storage.local.get(['aurevaState']);render(aurevaState||{});}catch(e){tell(e.message||'AI could not run.',true);}finally{b.disabled=false;} }
  async function correctCurrentPage(category) {
    const result = await chrome.runtime.sendMessage({ type: 'AUREVA_SET_PAGE_CATEGORY', category });
    if (!result?.ok) throw new Error(result?.error || 'Could not update this page category.');
    tell(result.message || 'Page category updated.');
    const { aurevaState } = await chrome.storage.local.get(['aurevaState']); render(aurevaState || {});
  }
  async function allowCurrentPageInFocus() {
    const result = await chrome.runtime.sendMessage({ type: 'AUREVA_ADD_CURRENT_TO_FOCUS_ALLOWLIST' });
    if (!result?.ok) throw new Error(result?.error || 'Could not add this site to Focus.');
    tell(result.message || 'Site added to Focus allowlist.');
    const { aurevaState } = await chrome.storage.local.get(['aurevaState']); render(aurevaState || {});
  }
  async function objectiveClick(index) { const i=Number(index); if(!Number.isInteger(i)||i<0||i>2)return;const stateNow=(await chrome.storage.local.get(['aurevaState'])).aurevaState||{};const defaults=['Work toward your main goal for 20 minutes','Move your body or get outside','Make time for a hobby, reading, connection or rest'];const labels=Array.isArray(stateNow.profile?.dailyObjectives)&&stateNow.profile.dailyObjectives.length===3?stateNow.profile.dailyObjectives:defaults;const types=['studying','exercise','hobby'];try{const r=await chrome.runtime.sendMessage({type:'AUREVA_COMPLETE_OBJECTIVE',key:`objective-${i+1}`,activityType:types[i],label:labels[i]});if(!r?.ok)throw new Error(r?.error||'Could not save this check-in.');tell(r.alreadyComplete?'That step is already counted today.':`Nice step — +${r.completion?.points||0} growth points.`);render(r.state||stateNow);}catch(e){tell(e.message||'Could not save this check-in.',true);} }
  async function feedbackLatest(rating) { try{const {aurevaState}=await chrome.storage.local.get(['aurevaState']);const latest=aurevaState?.aiCompanion?.lastDecision||(aurevaState?.aiCompanion?.history||[]).slice(-1)[0];if(!latest?.id)throw new Error('There is no AI decision to rate yet.');const r=await chrome.runtime.sendMessage({type:'AUREVA_AGENT_FEEDBACK',decisionId:latest.id,rating});if(!r?.ok)throw new Error(r?.error||'Could not save feedback.');tell('Thanks — this feedback will guide future suggestions.');const updated=await chrome.storage.local.get(['aurevaState']);render(updated.aurevaState||{});}catch(e){tell(e.message||'Could not save feedback.',true);} }

  function renderWidgetFromCurrentState(signal) {
    chrome.storage.local.get(['aurevaState']).then(({ aurevaState }) => render(aurevaState || {}, signal)).catch(() => {});
  }
  chrome.storage.local.get(['aurevaState','aurevaWidgetPosition','aurevaWidgetMinimized']).then(({ aurevaState, aurevaWidgetPosition, aurevaWidgetMinimized }) => {
    render(aurevaState || {});
    if (aurevaWidgetPosition) setPosition(aurevaWidgetPosition);
    if (aurevaWidgetMinimized) { root.classList.add('aureva-min'); if (minimizeButton) minimizeButton.textContent = '+'; }
  }).catch(() => {});
  chrome.storage.onChanged.addListener(changes => {
    if (changes.aurevaState) render(changes.aurevaState.newValue || {});
    if (changes.aurevaWidgetPosition?.newValue && !drag) setPosition(changes.aurevaWidgetPosition.newValue);
    if (changes.aurevaWidgetMinimized) {
      root.classList.toggle('aureva-min', Boolean(changes.aurevaWidgetMinimized.newValue));
      if (minimizeButton) minimizeButton.textContent = root.classList.contains('aureva-min') ? '+' : '−';
    }
  });
  if (minimizeButton) {
    minimizeButton.addEventListener('click', () => {
      root.classList.toggle('aureva-min');
      minimizeButton.textContent = root.classList.contains('aureva-min') ? '+' : '−';
      safeStorageSet({ aurevaWidgetMinimized: root.classList.contains('aureva-min') });
      const rect = root.getBoundingClientRect(); setPosition({ left: rect.left, top: rect.top }, true);
    });
  } else {
    console.warn('AURÉVA widget loaded without its minimize button; other controls remain available.');
  }
  shadow.addEventListener('click', event => {
    const view = event.target.closest('[data-aureva-view]'); if (view) { setWidgetView(view.dataset.aurevaView); return; }
    const duration = event.target.closest('[data-aureva-duration]'); if (duration && !duration.disabled) { selectedDuration=Number(duration.dataset.aurevaDuration)||50; renderWidgetFromCurrentState(); return; }
    const category = event.target.closest('[data-aureva-category]'); if (category && !category.disabled) { correctCurrentPage(category.dataset.aurevaCategory).catch(e => tell(e.message || 'Could not update page category.', true)); return; }
    const objective = event.target.closest('[data-objective]'); if (objective && !objective.disabled) { objective.disabled=true; objectiveClick(objective.dataset.objective); return; }
  });
  $('aureva-allow-focus').addEventListener('click', () => allowCurrentPageInFocus().catch(e => tell(e.message || 'Could not allow this site in Focus.', true)));
  $('aureva-open').addEventListener('click', async () => {
    if (Date.now() < suppressClickUntil) return;
    try { const result=await chrome.runtime.sendMessage({ type: 'AUREVA_OPEN_MINI_APP' }); tell(result?.fallback ? 'Chrome opened the full dashboard because the popup could not open.' : 'Requested the toolbar mini-app.'); }
    catch { tell('The toolbar mini-app could not open. Use Full dashboard instead.',true); }
  });
  $('aureva-dashboard').addEventListener('click', () => { if (Date.now() < suppressClickUntil) return; openFullDashboard('grow'); });
  $('aureva-coach').addEventListener('click', () => { if (Date.now() < suppressClickUntil) return; runQuickCoach(); });
  $('aureva-ai-helpful').addEventListener('click', () => feedbackLatest('helpful'));
  $('aureva-ai-notnow').addEventListener('click', () => feedbackLatest('not_now'));
  $('aureva-focus').addEventListener('click', async () => {
    if (Date.now() < suppressClickUntil) return;
    $('aureva-focus').disabled = true;
    try {
      const { aurevaState } = await chrome.storage.local.get(['aurevaState']);
      const session = aurevaState?.digitalAwareness?.activeFocusSession;
      const validFocus = session && Date.now() < Date.parse(session.endsAt);
      if (validFocus) { $('aureva-msg').textContent = `Strict Focus is locked until ${new Date(session.endsAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}. It cannot be ended early inside AURÉVA.`; return; }
      const result = await chrome.runtime.sendMessage({ type: 'AUREVA_START_FOCUS', durationMinutes: selectedDuration });
      $('aureva-msg').textContent = result?.ok ? `Strict Focus is on for ${selectedDuration} minutes. Non-essential sites are blocked.` : (result?.error || 'Could not start Focus.');
    } catch { $('aureva-msg').textContent = 'Could not change focus mode. Try the Chrome popup.'; }
    finally { $('aureva-focus').disabled = false; }
  });
  const handle = $('aureva-drag-handle');
  handle.addEventListener('pointerdown', event => {
    if (event.target.closest('button') || event.button !== 0) return;
    const rect = root.getBoundingClientRect();
    drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top, moved: false };
    handle.setPointerCapture?.(event.pointerId); event.preventDefault();
  });
  handle.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    setPosition({ left: drag.left + dx, top: drag.top + dy });
  });
  function endDrag(event) {
    if (!drag || (event && event.pointerId !== drag.pointerId)) return;
    const wasMoved = drag.moved, rect = root.getBoundingClientRect(); drag = null;
    if (wasMoved) { suppressClickUntil = Date.now() + 250; setPosition({ left: rect.left, top: rect.top }, true); }
  }
  handle.addEventListener('pointerup', endDrag); handle.addEventListener('pointercancel', endDrag);
  window.addEventListener('resize', () => { const r = root.getBoundingClientRect(); setPosition({ left: r.left, top: r.top }, true); });

  // Analyze once at load and again only when the route/content classification changes.
  analyzeAndSend();
  setInterval(() => {
    syncPageLocation();
    analyzeAndSend();
  }, 15000);

  // Friendly, local-only scrolling nudge during focus. No text or keystrokes are captured.
  let scrollStartedAt = 0, lastScrollAt = 0, nudgeSentForSession = null, nudgeInFlight = false;
  window.addEventListener('scroll', () => {
    const now = Date.now(); if (!lastScrollAt || now - lastScrollAt > 30000) scrollStartedAt = now; lastScrollAt = now;
  }, { passive: true });
  function showNudge(minutes) {
    if (document.getElementById('aureva-focus-toast')) return;
    const toast = document.createElement('div'); toast.id = 'aureva-focus-toast'; toast.textContent = `🐈 Tiny pause: you’ve been scrolling during focus for about ${minutes} minutes.`;
    toast.style.cssText = 'all:initial;position:fixed;z-index:2147483647;right:18px;bottom:18px;max-width:310px;padding:13px 15px;border:1px solid #cddfcd;border-radius:16px;background:#fbfff7;color:#264832;box-shadow:0 8px 32px #0002;font:13px/1.45 system-ui,sans-serif;';
    const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Got it'; close.style.cssText = 'display:block;margin-top:8px;border:0;border-radius:8px;padding:6px 10px;background:#e5f2e4;color:#244a30;font-weight:700;cursor:pointer;'; close.addEventListener('click', () => toast.remove()); toast.append(close); (document.body || document.documentElement).append(toast);
  }
  setInterval(async () => {
    if (!scrollStartedAt || Date.now() - lastScrollAt > 30000 || document.visibilityState !== 'visible' || nudgeInFlight) { if (scrollStartedAt && Date.now() - lastScrollAt > 30000) scrollStartedAt = 0; return; }
    try {
      const { aurevaState } = await chrome.storage.local.get(['aurevaState']); const session = aurevaState?.digitalAwareness?.activeFocusSession;
      if (!session || Date.now() >= Date.parse(session.endsAt)) { scrollStartedAt = 0; return; }
      if (nudgeSentForSession === session.id) return;
      const threshold = Math.max(3, Math.min(10, Number(aurevaState.digitalAwareness?.nudgeAfterMinutes) || 5)); const elapsed = (Date.now() - scrollStartedAt) / 60000;
      if (elapsed < threshold) return;
      nudgeInFlight = true; const result = await chrome.runtime.sendMessage({ type: 'AUREVA_SCROLL_NUDGE', observedMinutes: Math.round(elapsed) }).catch(() => null);
      nudgeSentForSession = session.id; scrollStartedAt = 0; if (result?.show) showNudge(result.observedMinutes || threshold);
    } catch {} finally { nudgeInFlight = false; }
  }, 10000);


  // Count actual recent scroll activity for feed/short-video escalation. We only send bounded
  // seconds and the extension derives the host from sender.url; no page text is sent.
  let scrollLastAccountAt = Date.now(), inactiveScrollReported = false, scrollMessageBusy = false;
  setInterval(async () => {
    const now = Date.now();
    if (scrollMessageBusy) return;
    const active = document.visibilityState === 'visible' && document.hasFocus() && lastScrollAt > 0 && now - lastScrollAt <= 25000;
    const becameInactive = lastScrollAt > 0 && now - lastScrollAt > 60000 && !inactiveScrollReported;
    const deltaSeconds = Math.max(0, Math.min(20, Math.floor((now - scrollLastAccountAt) / 1000)));
    scrollLastAccountAt = now;
    if (!active && !becameInactive) return; scrollMessageBusy = true;
    try {
      await chrome.runtime.sendMessage({ type: 'AUREVA_SCROLL_ACTIVITY', active, deltaSeconds: active ? deltaSeconds : 0 }).catch(() => null);
      if (!active) { inactiveScrollReported = true; lastScrollAt = 0; scrollStartedAt = 0; }
    } catch {} finally { scrollMessageBusy = false; }
  }, 15000);
  // A new scroll activity resets the inactive guard. This timestamp says only that scrolling
  // occurred; it never records which keys were pressed or the values typed into a page.
  window.addEventListener('scroll', () => { inactiveScrollReported = false; }, { passive: true, capture: true });

  // AI-tool site pause: an opt-in, local-only timed intermission on configured AI-tool domains.
  // It is not a detector of AI-written text on arbitrary sites. No page content or input values
  // are ever captured or sent. A Shadow DOM overlay fully masks the page until a deliberate choice.
  const AI_USAGE_KEY = 'aurevaAiSiteUsage';
  const DEFAULT_AI_DOMAINS = ['chatgpt.com','gemini.google.com','claude.ai','perplexity.ai','copilot.microsoft.com','poe.com','character.ai','deepseek.com','meta.ai'];
  const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const hostIsInList = (host, list) => Array.isArray(list) && list.some(item => { const d=String(item||'').toLowerCase().replace(/^www\./,''); return host===d || host.endsWith('.'+d); });
  const animalQuotes = [
    ['🐈','A tiny pause can make room for your own idea.'], ['🦦','You can use tools without letting the tool choose your whole day.'],
    ['🦊','Take a breath. What do you want to do with the next five minutes?'], ['🐼','One thoughtful next step is enough for now.'],
    ['🐸','Stretch, sip water, or look away from the screen for a moment.'], ['🐕','You are allowed to use technology intentionally, not endlessly.']
  ];
  let aiPauseHost = null, aiPauseTimer = null, aiPauseCountdown = null, aiPauseUsageBusy = false, aiDisclosureCheckBusy = false, aiPauseOverlayReason = null;
  let lastAiInteractionAt = Date.now(), aiUsageLastTickAt = Date.now();
  function noteAiInteraction() { lastAiInteractionAt = Date.now(); }
  ['pointerdown','keydown','wheel','click'].forEach(type => document.addEventListener(type, noteAiInteraction, { capture: true, passive: true }));
  function removeAiPauseOverlay() {
    if (aiPauseCountdown) clearInterval(aiPauseCountdown); aiPauseCountdown = null;
    if (aiPauseHost?.isConnected) aiPauseHost.remove(); aiPauseHost = null; aiPauseOverlayReason = null;
  }
  async function updateAiUsage(update) {
    const saved = await chrome.storage.local.get([AI_USAGE_KEY]);
    let data = saved?.[AI_USAGE_KEY] && typeof saved[AI_USAGE_KEY] === 'object' ? saved[AI_USAGE_KEY] : { day: localDay(), domains: {} };
    if (data.day !== localDay()) data = { day: localDay(), domains: {} };
    data.domains ||= {};
    const prior = data.domains[hostname] && typeof data.domains[hostname] === 'object' ? data.domains[hostname] : { seconds: 0, cooldownUntil: 0, interruptions: 0 };
    const next = update({ ...prior });
    data.domains[hostname] = next;
    // Bound the local-only state; oldest hosts fall out first.
    const entries = Object.entries(data.domains).slice(-40); data.domains = Object.fromEntries(entries);
    await chrome.storage.local.set({ [AI_USAGE_KEY]: data });
    return next;
  }
  function showAiPauseOverlay(interruptions = 0, reason = 'site-time') {
    if (aiPauseHost?.isConnected || document.visibilityState === 'hidden') return;
    aiPauseOverlayReason = reason;
    const isDisclosure = reason === 'disclosure';
    const title = isDisclosure ? 'This page has an AI-generated label' : 'Pause before the next prompt';
    const description = isDisclosure
      ? 'A clear AI-generated disclosure was found on this page. Take a moment to review it deliberately, or continue after a short pause.'
      : 'You have been actively using this AI tool for a while. Take a short reset, or continue intentionally after a brief pause.';
    const [animal, quote] = animalQuotes[Math.abs(Number(interruptions) || 0) % animalQuotes.length];
    aiPauseHost = document.createElement('div');
    aiPauseHost.id = 'aureva-ai-content-interruption-root';
    aiPauseHost.style.cssText = 'all:initial;position:fixed!important;inset:0!important;z-index:2147483647!important;display:block!important;';
    const sh = aiPauseHost.attachShadow({ mode: 'closed' });
    sh.innerHTML = `<style>:host{all:initial;color-scheme:light}*{box-sizing:border-box}.veil{position:fixed;inset:0;display:grid;place-items:center;padding:22px;background:#F5F2EC;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:#18243A}.card{width:min(520px,100%);padding:clamp(24px,5vw,42px);background:linear-gradient(135deg,#FFFEFC 0%,#F0ECF8 72%,#FBF4E4 100%);border:1px solid #C7B8E8;border-radius:22px;box-shadow:0 12px 36px #18243A18;text-align:center}.eyebrow{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#7778AC;font-weight:800}.animal{font-size:64px;line-height:1.2;margin:16px;filter:none}.card h1{font-size:clamp(24px,5vw,34px);line-height:1.15;margin:10px 0;color:#18243A}.quote{color:#59657C;line-height:1.6;font-size:15px;margin:0 auto 20px;max-width:390px}.count{min-height:24px;font-weight:800;color:#8F91C9;margin:12px 0}.actions{display:grid;grid-template-columns:1fr;gap:10px;margin-top:18px}.btn{appearance:none;border:1px solid #8F91C9;border-radius:13px;padding:13px 16px;background:#8F91C9;color:#18243A;font:800 14px system-ui;cursor:pointer}.btn.secondary{background:#C7B8E8;color:#18243A;border-color:#8F91C9}.btn:focus-visible{outline:3px solid #8F91C9;outline-offset:3px}.btn:disabled{opacity:.6;cursor:wait}.fine{font-size:11px;color:#59657C;margin-top:18px}@media(prefers-reduced-motion:reduce){.btn{transition:none}}@media(min-width:520px){.actions{grid-template-columns:1fr 1fr}}</style><div class="veil"><section class="card" role="dialog" aria-modal="true" aria-labelledby="aureva-title"><div class="eyebrow">A small AURÉVA pause</div><div class="animal" aria-hidden="true">${animal}</div><h1 id="aureva-title">${title}</h1><p class="quote">${quote}</p><p class="quote">${description}</p><div class="count" id="count"></div><div class="actions"><button class="btn" id="reset">Take a 2-minute reset</button><button class="btn secondary" id="continue">Continue intentionally · 10 seconds</button></div><p class="fine">This pause is stored locally. AURÉVA never reads or uploads your prompts or responses.</p></section></div>`;
    (document.documentElement || document.body).append(aiPauseHost);
    const count = sh.getElementById('count'), reset = sh.getElementById('reset'), cont = sh.getElementById('continue');
    let mode = 'choose', remaining = 0;
    function startCountdown(seconds, nextMode) {
      if (aiPauseCountdown) clearInterval(aiPauseCountdown);
      mode = nextMode; remaining = seconds; reset.disabled = true; cont.disabled = true;
      count.textContent = nextMode === 'reset' ? 'Quiet time · 2:00' : 'Take a breath · 10';
      aiPauseCountdown = setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          clearInterval(aiPauseCountdown); aiPauseCountdown = null; reset.disabled = false; cont.disabled = false;
          if (mode === 'reset') { reset.textContent = 'I’m ready to return'; reset.onclick = async () => { await updateAiUsage(x => ({ ...x, seconds: 0, cooldownUntil: Date.now()+10*60000, lastShownAt: Date.now() })); removeAiPauseOverlay(); }; count.textContent = 'Two minutes complete. Return when ready.'; }
          else { cont.textContent = 'Ready — continue'; cont.onclick = async () => { await updateAiUsage(x => ({ ...x, seconds: 0, cooldownUntil: Date.now()+15*60000, lastShownAt: Date.now() })); removeAiPauseOverlay(); }; count.textContent = 'You’ve taken a deliberate pause.'; }
        } else count.textContent = nextMode === 'reset' ? `Quiet time · ${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}` : `Take a breath · ${remaining}`;
      }, 1000);
    }
    reset.addEventListener('click', () => { if (mode === 'choose') startCountdown(120,'reset'); });
    cont.addEventListener('click', () => { if (mode === 'choose') startCountdown(10,'continue'); });
  }
  // Annotate only content that is explicitly disclosed or semantically marked as AI-generated.
  // Prefer a bounded media/post card; never alter a whole page, form, chat or navigation.
  let aiItemsLabeledThisPage = 0;
  const MAX_AI_ITEMS_PER_PAGE = 5;
  function safeAiAnnotationTarget(marker) {
    if (!marker || !marker.isConnected || !marker.parentElement) return null;
    let node = marker;
    for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
      if (node === document.body || node === document.documentElement) break;
      let forbidden = false;
      try { forbidden = Boolean(node.matches('nav,header,footer,aside,form,[role="navigation"],[role="log"],[role="textbox"],[contenteditable="true"],[class*="chat" i],[id*="chat" i],[class*="message" i],[id*="message" i],#aureva-floating-widget,#aureva-ai-content-interruption-root,[data-aureva-ai-replacement]')); } catch {}
      if (forbidden) break;
      const tag = String(node.tagName || '').toLowerCase();
      const structured = node.hasAttribute?.('data-ai-generated') && !['false','0','no','none'].includes(String(node.getAttribute('data-ai-generated') || '').toLowerCase())
        || ['true','1','yes'].includes(String(node.getAttribute?.('data-ai-content') || '').toLowerCase())
        || ['generated','ai-generated','synthetic'].includes(String(node.getAttribute?.('data-ai-origin') || '').toLowerCase())
        || /trainedalgorithmicmedia(?:\/|$)/i.test(String(node.getAttribute?.('data-iptc-digital-source-type') || node.getAttribute?.('data-digital-source-type') || '').replace(/\s+/g,''))
        || /ai[-_ ]generated/i.test(`${node.className?.baseVal || node.className || ''} ${node.id || ''} ${node.getAttribute?.('data-testid') || ''}`);
      let hasMedia = ['img','video','canvas','picture','svg'].includes(tag);
      try { hasMedia = hasMedia || Boolean(node.querySelector?.('img,video,canvas,picture,svg')); } catch {}
      let hintedCard = false;
      try { hintedCard = node.matches('figure,picture,[role="img"],[role="figure"],[role="article"],article,[data-testid*="post" i],[data-testid*="media" i],[class*="media" i],[class*="image" i],[class*="attachment" i],[class*="post" i],[class*="card" i]'); } catch {}
      // Structured metadata on a content container is strongest. Plain visible disclosure labels
      // require a bounded post or media card before an inline badge is added.
      const textLength = (node.innerText || node.textContent || '').trim().length;
      let textPost = false;
      try { textPost = node.matches('article,[role="article"],[data-testid*="post" i],[class*="post" i]') && textLength >= 80 && textLength <= 12000; } catch {}
      const suitable = (structured && (hasMedia || textLength > 80)) || (hintedCard && hasMedia) || textPost;
      if (!suitable) continue;
      const rect = node.getBoundingClientRect?.();
      if (rect && rect.width > 0 && rect.height > 0) {
        const viewportArea = Math.max(1, window.innerWidth * window.innerHeight);
        if (rect.width * rect.height > viewportArea * 0.88) continue;
      }
      return node;
    }
    return null;
  }
  function annotateAiItem(target, index) {
    if (!target?.isConnected || !target.parentNode || target.closest?.('[data-aureva-ai-origin-badge]')) return false;
    if (aiItemsLabeledThisPage >= MAX_AI_ITEMS_PER_PAGE) return false;
    if (target.parentElement?.querySelector?.(':scope > [data-aureva-ai-origin-badge]')) return false;
    const hasMedia = Boolean(target.matches?.('img,video,picture,canvas,svg') || target.querySelector?.('img,video,picture,canvas,svg'));
    const badge = document.createElement('div');
    badge.dataset.aurevaAiOriginBadge = 'true';
    badge.setAttribute('role', 'note');
    badge.setAttribute('aria-label', hasMedia
      ? 'The page explicitly labels this media as AI-generated.'
      : 'The page explicitly labels this text or post as AI-generated.');
    badge.style.cssText = 'display:block;box-sizing:border-box;width:max-content;max-width:100%;margin:7px 0;padding:6px 10px;border:1px solid #7667d8;border-radius:999px;background:#211d45;color:#e9e6ff;font:700 11px/1.35 system-ui,sans-serif;letter-spacing:.01em;';
    badge.textContent = hasMedia ? '✦ AI-generated media · page disclosure found' : '✦ AI-generated text · page disclosure found';
    try { target.parentNode.insertBefore(badge, target); }
    catch { return false; }
    aiItemsLabeledThisPage += 1;
    return true;
  }

  let aiDisclosureToast = null;
  function showAiDisclosureToast(count = 1) {
    if (aiDisclosureToast?.isConnected || document.visibilityState === 'hidden') return;
    const toast = document.createElement('div');
    aiDisclosureToast = toast;
    toast.id = 'aureva-ai-disclosure-notice';
    toast.style.cssText = 'all:initial;position:fixed;right:18px;bottom:18px;z-index:2147483647;width:min(330px,calc(100vw - 36px));';
    const shadow = toast.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `<style>:host{all:initial;color-scheme:light}*{box-sizing:border-box;font-family:Inter,system-ui,sans-serif}.card{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border:1px solid #D8D1E8;border-radius:14px;background:linear-gradient(120deg,#FFFEFC,#F0ECF8);color:#18243A;box-shadow:0 5px 18px #18243A12;font-size:12px;line-height:1.45}.mark{font-size:19px;color:#8F91C9}.copy{flex:1}.copy b{display:block;margin-bottom:3px}.copy span{color:#59657C}.close{border:0;background:transparent;color:#8F91C9;font-size:18px;cursor:pointer}</style><section class="card" role="status" aria-live="polite"><span class="mark">✦</span><div class="copy"><b>This page labels AI-generated content</b><span>The page explicitly labels ${Math.max(1, Math.min(5, Number(count)||1))} item(s) as AI-generated. AURÉVA does not guess when there is no clear evidence.</span></div><button class="close" type="button" aria-label="Dismiss">×</button></section>`;
    shadow.querySelector('button').addEventListener('click', () => { toast.remove(); aiDisclosureToast = null; });
    (document.documentElement || document.body).append(toast);
    window.setTimeout(() => { if (toast.isConnected) toast.remove(); if (aiDisclosureToast === toast) aiDisclosureToast = null; }, 12000);
  }

  async function tickAiSitePause() {
    if (aiPauseUsageBusy) return; aiPauseUsageBusy = true;
    try {
      const stored = await chrome.storage.local.get(['aurevaState']); const state = stored?.aurevaState || {};
      const protect = state.digitalProtection || {};
      const featureEnabled = protect.aiContentInterruptionEnabled === true;
      const isAiToolSite = hostIsInList(hostname, (protect.aiToolDomains?.length ? protect.aiToolDomains : DEFAULT_AI_DOMAINS));
      if (!featureEnabled) { removeAiPauseOverlay(); return; }
      if (!isAiToolSite) { if (aiPauseOverlayReason === 'site-time') removeAiPauseOverlay(); return; }
      const now = Date.now(); const delta = Math.max(0, Math.min(20, Math.floor((now - aiUsageLastTickAt)/1000))); aiUsageLastTickAt = now;
      const active = document.visibilityState === 'visible' && document.hasFocus() && now - lastAiInteractionAt <= 180000 && !aiPauseHost;
      const current = await updateAiUsage(x => {
        x.seconds = Math.max(0, Math.min(86400, Number(x.seconds)||0)); x.cooldownUntil = Math.max(0, Number(x.cooldownUntil)||0); x.interruptions = Math.max(0, Number(x.interruptions)||0);
        if (active && now >= x.cooldownUntil) x.seconds = Math.min(86400, x.seconds + delta);
        return x;
      });
      if (active && now >= current.cooldownUntil && current.seconds >= Math.max(3,Math.min(15,Number(protect.aiContentThresholdMinutes)||5))*60) {
        const shown = await updateAiUsage(x => ({ ...x, seconds: 0, interruptions: Math.min(100000,(Number(x.interruptions)||0)+1), lastShownAt: now, cooldownUntil: now + 15*60000 }));
        showAiPauseOverlay(shown.interruptions - 1);
      }
    } catch {} finally { aiPauseUsageBusy = false; }
  }
  async function tickAiDisclosureLabels() {
    if (aiDisclosureCheckBusy || aiPauseHost?.isConnected || document.visibilityState === 'hidden') return;
    aiDisclosureCheckBusy = true;
    try {
      const stored = await chrome.storage.local.get(['aurevaState']);
      const state = stored?.aurevaState || {};
      const protect = state.digitalProtection || {};
      if (protect.aiContentInterruptionEnabled !== true) return;
      const aiDomains = protect.aiToolDomains?.length ? protect.aiToolDomains : DEFAULT_AI_DOMAINS;
      // Configured AI-tool sites use the separate active-time pause. Other pages are labelled
      // only when the page itself exposes an explicit disclosure or structured metadata marker.
      if (hostIsInList(hostname, aiDomains)) return;
      const detector = globalThis.AUREVALocalAiDisclosureDetector;
      const find = detector?.findExplicitAiDisclosures;
      const matches = typeof find === 'function' ? find(document, MAX_AI_ITEMS_PER_PAGE) : [];
      if (!matches.length) return;
      const now = Date.now();
      const active = document.visibilityState === 'visible' && document.hasFocus() && now - lastAiInteractionAt <= 180000;
      if (!active) return;
      const local = await chrome.storage.local.get([AI_USAGE_KEY]);
      const usage = local?.[AI_USAGE_KEY]?.domains?.[hostname] || {};
      if (Number(usage.disclosureCooldownUntil) > now) return;
      let labeled = 0;
      for (const [index, marker] of matches.entries()) {
        if (!marker) continue;
        const target = safeAiAnnotationTarget(marker);
        if (target && annotateAiItem(target, index)) labeled += 1;
        if (labeled >= MAX_AI_ITEMS_PER_PAGE) break;
      }
      if (labeled) {
        await updateAiUsage(x => ({ ...x, interruptions: Math.min(100000, (Number(x.interruptions) || 0) + labeled), lastShownAt: now, lastReason: 'explicit-ai-disclosure-label', disclosureCooldownUntil: now + 10 * 60000 }));
      } else {
        // If a disclosure exists but its layout is not a safe item card, show a small notice.
        // Never replace an article, hide an ambiguous element, or interrupt the page.
        showAiDisclosureToast(matches.length);
        await updateAiUsage(x => ({ ...x, lastShownAt: now, lastReason: 'explicit-ai-disclosure-notice', disclosureCooldownUntil: now + 10 * 60000 }));
      }
    } catch {} finally { aiDisclosureCheckBusy = false; }
  }
  setInterval(tickAiSitePause, 15000);
  setInterval(tickAiDisclosureLabels, 15000);
  tickAiSitePause();
  tickAiDisclosureLabels();
  try { chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.aurevaState && changes.aurevaState.newValue?.digitalProtection?.aiContentInterruptionEnabled === false) removeAiPauseOverlay(); }); } catch {}

  // In-page reminders are handled by notification-content.js so they survive widget startup failures.
})();
