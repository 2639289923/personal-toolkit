/*
 * ChatGPT Conversation Toolkit - Timeline
 */
// ============ 时间线功能 ============

let timelineBoundScrollRoot = null;
let timelineWindowScrollBound = false;
let timelineHighlightedNode = null;
let timelinePendingJump = null;

const getTimelineElements = () => {
  const timeline = document.getElementById(TIMELINE_ID);
  if (!timeline) {
    return null;
  }

  return {
    timeline,
    track: timeline.querySelector(`#${TIMELINE_TRACK_ID}`),
    count: timeline.querySelector(`#${TIMELINE_COUNT_ID}`),
    content: timeline.querySelector(`.${TIMELINE_CONTENT_CLASS}`),
    preview: timeline.querySelector(`#${TIMELINE_PREVIEW_ID}`),
    hint: timeline.querySelector(`#${TIMELINE_HINT_ID}`),
  };
};

const ensureTimelineTrackContent = (track) => {
  if (!(track instanceof HTMLElement)) {
    return null;
  }

  const existingContent = track.querySelector(`.${TIMELINE_CONTENT_CLASS}`);
  if (existingContent instanceof HTMLElement) {
    return existingContent;
  }

  const content = document.createElement("div");
  content.className = TIMELINE_CONTENT_CLASS;
  while (track.firstChild) {
    content.appendChild(track.firstChild);
  }
  track.appendChild(content);
  return content;
};

const getTimelineMessageKey = (node, index) => {
  if (!(node instanceof HTMLElement)) {
    return `timeline-user-${index}`;
  }

  const messageId =
    node.getAttribute("data-message-id") ||
    node.querySelector("[data-message-id]")?.getAttribute("data-message-id") ||
    "";
  if (messageId) {
    return `mid:${messageId}`;
  }

  const turnTestId =
    node.getAttribute("data-testid") ||
    node.querySelector('[data-testid^="conversation-turn-"]')?.getAttribute("data-testid") ||
    "";
  if (turnTestId) {
    // Append index to avoid collisions when testid is duplicated in nested/virtualized structures.
    return `tid:${turnTestId}:${index}`;
  }

  return `timeline-user-${index}`;
};

const getTimelineSourceNodes = (transcript = getChatGPTTranscript()) => {
  if (transcript) {
    return Array.from(transcript.querySelectorAll("[data-user-message-bubble]"));
  }

  const main = document.querySelector("main");
  if (!main) {
    return [];
  }

  const candidates = Array.from(main.querySelectorAll('[data-message-author-role="user"]'));
  const normalized = candidates.map((node) => normalizeMessageNode(node)).filter(Boolean);

  const filteredByConversation = (() => {
    if (!state.conversationKey) {
      return normalized;
    }
    const scoped = normalized.filter((node) => {
      const nodeConversationId = getNodeConversationId(node);
      return !nodeConversationId || nodeConversationId === state.conversationKey;
    });
    return scoped.length > 0 ? scoped : normalized;
  })();

  const uniqueNodes = [];
  const seenNodes = new Set();
  filteredByConversation.forEach((node) => {
    if (!(node instanceof HTMLElement) || seenNodes.has(node) ||
        node.classList.contains("chatgpt-toolkit-folded-message")) {
      return;
    }
    seenNodes.add(node);
    uniqueNodes.push(node);
  });

  return uniqueNodes;
};

const normalizeTimelineText = (text) => (text || "").replace(/\s+/g, " ").trim();
const truncateTimelineText = (text, maxLength = 110) =>
  text.length <= maxLength ? text : `${text.slice(0, maxLength)}...`;
const clampTimelineValue = (value, min, max) => Math.min(Math.max(value, min), max);

const parseTimelineTimestampCandidate = (value) => {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  const text = String(value).trim();
  if (!text) {
    return null;
  }

  if (/^\d{10}$/.test(text)) {
    const numeric = Number(text);
    return Number.isFinite(numeric) ? numeric * 1000 : null;
  }

  if (/^\d{11,16}$/.test(text)) {
    const numeric = Number(text);
    return Number.isFinite(numeric) ? numeric : null;
  }

  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) {
    return null;
  }
  return parsed;
};

const extractTimelineTimestamp = (node, index, previousTimestamp) => {
  const directCandidates = [
    node.getAttribute("data-timestamp"),
    node.getAttribute("data-created-at"),
    node.getAttribute("data-time"),
    node.getAttribute("datetime"),
  ];

  for (const candidate of directCandidates) {
    const parsed = parseTimelineTimestampCandidate(candidate);
    if (parsed !== null) {
      return parsed;
    }
  }

  const nestedSelectors = [
    "time[datetime]",
    "[data-timestamp]",
    "[data-created-at]",
    "[datetime]",
  ];

  for (const selector of nestedSelectors) {
    const element = node.querySelector(selector);
    if (!(element instanceof HTMLElement)) {
      continue;
    }
    const parsed = parseTimelineTimestampCandidate(
      element.getAttribute("datetime") ||
      element.getAttribute("data-timestamp") ||
      element.getAttribute("data-created-at") ||
      element.getAttribute("data-time")
    );
    if (parsed !== null) {
      return parsed;
    }
  }

  if (Number.isFinite(previousTimestamp)) {
    return previousTimestamp + 60000;
  }
  return index * 60000;
};

const pickNearestUnselectedIndex = (items, targetTimestamp, selectedIndexes) => {
  let bestIndex = -1;
  let bestDistance = Number.POSITIVE_INFINITY;

  items.forEach((item, index) => {
    if (selectedIndexes.has(index)) {
      return;
    }
    const distance = Math.abs(item.timestamp - targetTimestamp);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  });

  return bestIndex;
};

const limitTimelineItems = (items, maxNodes = 20) => {
  if (items.length <= maxNodes) {
    return items.map((item) => ({ ...item }));
  }

  const minTimestamp = items[0].timestamp;
  const maxTimestamp = items[items.length - 1].timestamp;
  const selectedIndexes = new Set();

  if (maxTimestamp <= minTimestamp) {
    for (let i = 0; i < maxNodes; i += 1) {
      const index = Math.round((i * (items.length - 1)) / Math.max(1, maxNodes - 1));
      selectedIndexes.add(index);
    }
  } else {
    for (let i = 0; i < maxNodes; i += 1) {
      const ratio = i / Math.max(1, maxNodes - 1);
      const targetTimestamp = minTimestamp + (maxTimestamp - minTimestamp) * ratio;
      const picked = pickNearestUnselectedIndex(items, targetTimestamp, selectedIndexes);
      if (picked >= 0) {
        selectedIndexes.add(picked);
      }
    }
  }

  const indexes = Array.from(selectedIndexes).sort((left, right) => left - right);
  return indexes.map((index) => ({ ...items[index] }));
};

const assignTimelinePositions = (items) => {
  if (items.length <= 1) {
    return items.map((item) => ({ ...item, position: 0.5 }));
  }

  const minTimestamp = items[0].timestamp;
  const maxTimestamp = items[items.length - 1].timestamp;

  if (maxTimestamp <= minTimestamp) {
    return items.map((item, index) => ({
      ...item,
      position: clampTimelineValue(index / (items.length - 1), 0.02, 0.98),
    }));
  }

  return items.map((item) => ({
    ...item,
    position: clampTimelineValue(
      (item.timestamp - minTimestamp) / (maxTimestamp - minTimestamp),
      0.02,
      0.98
    ),
  }));
};

const buildTimelineSignature = (items) =>
  items.map((item) => `${item.key}:${item.order}:${Math.round(item.position * 1000)}`).join("|");

const buildTimelineSourceSignature = (nodes) =>
  nodes.map((node, index) => getTimelineMessageKey(node, index)).join("|");

const isSameTimelineSource = (nodes, signature) =>
  timelineState.sourceSignature === signature &&
  timelineState.sourceNodes.length === nodes.length &&
  nodes.every((node, index) => node === timelineState.sourceNodes[index]);

const calculateTimelineContentHeight = (trackHeight, itemCount) => {
  const safeTrackHeight = Math.max(1, Math.round(trackHeight));
  if (itemCount <= TIMELINE_VISIBLE_NODE_CAPACITY) {
    return safeTrackHeight;
  }
  const ratio = itemCount / TIMELINE_VISIBLE_NODE_CAPACITY;
  return Math.max(safeTrackHeight, Math.round(safeTrackHeight * ratio));
};

const getTimelineTrackMaxScrollTop = (track) =>
  Math.max(0, track.scrollHeight - track.clientHeight);

const normalizeTimelineWheelDelta = (event) => {
  let delta = event.deltaY;
  if (event.deltaMode === 1) {
    delta *= 16;
  } else if (event.deltaMode === 2) {
    delta *= Math.max(window.innerHeight * 0.85, 320);
  }

  if (delta !== 0 && Math.abs(delta) < 2) {
    return delta > 0 ? 2 : -2;
  }
  return delta;
};

const compressTimelineWheelDelta = (delta) => {
  if (delta === 0) {
    return 0;
  }
  const distance = clampTimelineValue(
    Math.abs(delta) * TIMELINE_WHEEL_DISTANCE_SCALE,
    TIMELINE_WHEEL_MIN_STEP,
    TIMELINE_WHEEL_MAX_STEP
  );
  return delta > 0 ? distance : -distance;
};

const isTimelineInteractionLocked = () => timelineState.pointerDown || timelineState.dragging;

const markTimelineRefreshPending = () => {
  timelineState.refreshPending = true;
};

const updateTimelineBubblePlacement = () => {
  const elements = getTimelineElements();
  const timeline = elements?.timeline;
  if (!(timeline instanceof HTMLElement)) {
    return;
  }
  if (isTimelineInteractionLocked()) {
    return;
  }

  const timelineRect = timeline.getBoundingClientRect();
  const previewWidth = elements.preview instanceof HTMLElement
    ? Math.max(220, Math.round(elements.preview.getBoundingClientRect().width || 0))
    : 240;
  const hintWidth = elements.hint instanceof HTMLElement
    ? Math.max(120, Math.round(elements.hint.getBoundingClientRect().width || 0))
    : 140;
  const sideBubbleWidth = Math.max(previewWidth, hintWidth);
  const rightSpace = window.innerWidth - timelineRect.right;
  const leftSpace = timelineRect.left;
  const shouldFlip = rightSpace < sideBubbleWidth + 20 && leftSpace > rightSpace;
  timeline.classList.toggle("is-flipped", shouldFlip);

  const hintHeight = elements.hint instanceof HTMLElement
    ? Math.max(30, Math.round(elements.hint.getBoundingClientRect().height || 0))
    : 30;
  const bottomSpace = window.innerHeight - timelineRect.bottom;
  const shouldShowHintOnTop = bottomSpace < hintHeight + 16;
  timeline.classList.toggle("is-hint-top", shouldShowHintOnTop);
};

const hideTimelineHint = () => {
  const elements = getTimelineElements();
  const hint = elements?.hint;
  if (!(hint instanceof HTMLElement)) {
    return;
  }
  hint.classList.remove("is-visible");
  hint.textContent = "";
};

const showTimelineHint = (message) => {
  const elements = getTimelineElements();
  const hint = elements?.hint;
  if (!(hint instanceof HTMLElement)) {
    return;
  }
  if (timelineHintTimer) {
    clearTimeout(timelineHintTimer);
  }
  hint.textContent = message;
  updateTimelineBubblePlacement();
  hint.classList.add("is-visible");
  timelineHintTimer = setTimeout(() => {
    hint.classList.remove("is-visible");
    timelineHintTimer = null;
  }, 2000);
};

const hideTimelinePreview = () => {
  const elements = getTimelineElements();
  const preview = elements?.preview;
  if (!(preview instanceof HTMLElement)) {
    return;
  }
  preview.classList.remove("is-visible");
  preview.textContent = "";
  timelineState.hoverIndex = -1;
};

const showTimelinePreview = (index) => {
  if (index < 0 || index >= timelineState.items.length) {
    hideTimelinePreview();
    return;
  }

  const elements = getTimelineElements();
  const preview = elements?.preview;
  if (!(preview instanceof HTMLElement)) {
    return;
  }

  const item = timelineState.items[index];
  if (!item) {
    hideTimelinePreview();
    return;
  }

  if (timelineState.hoverIndex === index && preview.classList.contains("is-visible")) {
    return;
  }

  timelineState.hoverIndex = index;
  preview.textContent = truncateTimelineText(
    item.previewText || t("timeline.previewFallback", { index: item.order || index + 1 })
  );
  updateTimelineBubblePlacement();
  preview.classList.add("is-visible");
};

const updateTimelineActiveUi = () => {
  const elements = getTimelineElements();
  const track = elements?.track;
  if (!(track instanceof HTMLElement)) {
    return;
  }

  const nodes = track.querySelectorAll(".chatgpt-toolkit-timeline-node");
  nodes.forEach((node) => {
    const element = node;
    if (!(element instanceof HTMLElement)) {
      return;
    }
    const index = Number(element.dataset.timelineIndex);
    if (Number.isNaN(index)) {
      return;
    }
    const active = index === timelineState.activeIndex;
    element.classList.toggle("is-active", active);
    if (active) {
      element.setAttribute("aria-current", "true");
    } else {
      element.removeAttribute("aria-current");
    }
  });
};

const highlightTimelineMessageNode = (node) => {
  if (!(node instanceof HTMLElement)) {
    return;
  }
  if (timelineHighlightTimer) {
    clearTimeout(timelineHighlightTimer);
  }
  timelineHighlightedNode?.classList.remove("chatgpt-toolkit-timeline-target");
  timelineHighlightedNode = node;
  node.classList.add("chatgpt-toolkit-timeline-target");
  timelineHighlightTimer = setTimeout(() => {
    node.classList.remove("chatgpt-toolkit-timeline-target");
    timelineHighlightedNode = null;
    timelineHighlightTimer = null;
  }, 1400);
};

const jumpToTimelineItem = (item) => {
  if (item.node?.isConnected) {
    timelinePendingJump = null;
    item.node.scrollIntoView({ behavior: "smooth", block: "center" });
    highlightTimelineMessageNode(item.node);
    return;
  }

  const root = getChatGPTTranscript()?.closest("[data-thread-reading], [data-mcp-app-scroll-host]");
  if (!root || !Number.isFinite(item.viewportCenter)) {
    showTimelineHint(t("timeline.jumpUnavailable"));
    return;
  }

  const pending = { key: item.key, conversation: state.conversationKey };
  timelinePendingJump = pending;
  root.scrollTo({ top: item.viewportCenter - root.clientHeight / 2, behavior: "instant" });
  scheduleTimelineRefresh();
  setTimeout(() => {
    if (timelinePendingJump === pending) {
      timelinePendingJump = null;
      if (timelineState.visible && getConversationKey() === pending.conversation) {
        showTimelineHint(t("timeline.jumpUnavailable"));
      }
    }
  }, 1000);
};

const setTimelineActiveIndex = (index, options = {}) => {
  if (index < 0 || index >= timelineState.items.length) {
    updateTimelineCount(0, timelineState.totalUserCount);
    return;
  }

  const { scrollToMessage = false } = options;
  timelineState.activeIndex = index;
  updateTimelineActiveUi();

  const item = timelineState.items[index];
  if (!item) {
    updateTimelineCount(0, timelineState.totalUserCount);
    return;
  }
  const currentOrder = Number.isFinite(item.order) ? item.order : index + 1;
  updateTimelineCount(currentOrder, timelineState.totalUserCount);

  if (scrollToMessage) {
    jumpToTimelineItem(item);
  }
};

const buildTimelineItemsFromSourceNodes = (userNodes) => {
  const withTimestamps = [];
  let previousTimestamp = null;

  userNodes.forEach((node, index) => {
    const timestamp = extractTimelineTimestamp(node, index, previousTimestamp);
    previousTimestamp = timestamp;
    const previewText = normalizeTimelineText(extractMessageText(node));
    withTimestamps.push({
      key: getTimelineMessageKey(node, index),
      node,
      timestamp,
      order: index + 1,
      previewText,
    });
  });

  const sortedItems = withTimestamps
    .slice()
    .sort((left, right) => left.timestamp - right.timestamp);
  const limitedItems = limitTimelineItems(sortedItems, TIMELINE_MAX_NODES);
  return {
    items: assignTimelinePositions(limitedItems),
    totalUserCount: withTimestamps.length,
  };
};

const getVirtualizedUserKey = (node, index = -1) => {
  const unit = node.closest("[data-content-search-unit-key], [data-chatgpt-search-unit-key]");
  const unitKey = unit?.getAttribute("data-content-search-unit-key") ||
    unit?.getAttribute("data-chatgpt-search-unit-key");
  return unitKey ? "unit:" + unitKey : "mounted:" + index;
};

const collectVirtualizedUsers = (nodes, viewport) => {
  const entries = new Map();
  nodes.forEach((node, index) => {
    const bounds = getTimelineItemViewportBounds(node, viewport);
    if (!bounds) return;
    const key = getVirtualizedUserKey(node, index);
    entries.set(key, {
      key,
      node,
      timestamp: bounds.top,
      previewText: truncateTimelineText(normalizeTimelineText(node.textContent), 220),
      viewportTop: bounds.top,
      viewportBottom: bounds.bottom,
      viewportCenter: bounds.center,
    });
  });
  return entries;
};

const getVirtualizedTimelineData = (nodes) => {
  const mounted = collectVirtualizedUsers(nodes, getTimelineViewportMetrics());
  const indexed = new Map(timelineState.indexedUsers);
  mounted.forEach(({ node, ...entry }, key) => {
    indexed.set(key, entry);
    if (key.startsWith("unit:")) timelineState.indexedUsers.set(key, entry);
  });
  const fold = state.virtualCollapse;
  if (fold) {
    const first = indexed.get(fold.firstKey);
    if (first) fold.top = first.viewportTop;
  }

  if (timelinePendingJump?.conversation === state.conversationKey) {
    const node = mounted.get(timelinePendingJump.key)?.node;
    if (node) {
      jumpToTimelineItem({ node });
    }
  }

  const items = Array.from(indexed.values())
    .filter(entry => !fold || !fold.knownOlder.has(entry.key) && entry.viewportTop >= fold.top - 1)
    .sort((left, right) => left.timestamp - right.timestamp)
    .map((entry, index) => ({ ...entry, order: index + 1, node: mounted.get(entry.key)?.node || null }));
  return {
    items: assignTimelinePositions(limitTimelineItems(items, TIMELINE_MAX_NODES)),
    totalUserCount: items.length,
  };
};

const syncTimelineNodeButtons = (content, items, contentHeight) => {
  if (!(content instanceof HTMLElement)) {
    return;
  }

  const existingButtons = Array.from(content.querySelectorAll(".chatgpt-toolkit-timeline-node"));
  const existingByKey = new Map();
  existingButtons.forEach((button) => {
    if (button instanceof HTMLButtonElement) {
      const key = button.dataset.timelineKey || "";
      if (key) {
        existingByKey.set(key, button);
      }
    }
  });

  const fragment = document.createDocumentFragment();
  const verticalPadding = 10;
  const usableHeight = Math.max(1, contentHeight - verticalPadding * 2);

  items.forEach((item, index) => {
    let nodeButton = existingByKey.get(item.key);
    if (!(nodeButton instanceof HTMLButtonElement)) {
      nodeButton = document.createElement("button");
      nodeButton.type = "button";
      nodeButton.className = "chatgpt-toolkit-timeline-node";
      nodeButton.innerHTML = `<span class="chatgpt-toolkit-timeline-dot"></span>`;
    }

    existingByKey.delete(item.key);
    nodeButton.dataset.timelineIndex = String(index);
    nodeButton.dataset.timelineKey = item.key;
    nodeButton.setAttribute("aria-label", t("timeline.jumpAria", { index: item.order || index + 1 }));

    const topPx = verticalPadding + item.position * usableHeight;
    const nextTop = `${topPx.toFixed(2)}px`;
    if (nodeButton.style.top !== nextTop) {
      nodeButton.style.top = nextTop;
    }

    fragment.appendChild(nodeButton);
  });

  existingByKey.forEach((button) => button.remove());
  content.replaceChildren(fragment);
};

const getTimelineActiveScrollRoot = () => {
  if (timelineBoundScrollRoot instanceof HTMLElement && timelineBoundScrollRoot.isConnected) {
    return timelineBoundScrollRoot;
  }

  if (timelineWindowScrollBound) {
    return document.scrollingElement instanceof HTMLElement ? document.scrollingElement : null;
  }

  return resolveTimelineScrollRoot();
};

const getTimelineViewportMetrics = (scrollRoot = getTimelineActiveScrollRoot()) => {
  const windowHeight = Math.max(
    0,
    window.innerHeight || document.documentElement?.clientHeight || 0,
  );
  const windowScrollTop = Math.max(
    0,
    window.scrollY || window.pageYOffset || document.documentElement?.scrollTop || 0,
  );
  const fallbackViewport = {
    top: windowScrollTop,
    bottom: windowScrollTop + windowHeight,
    center: windowScrollTop + windowHeight / 2,
    isDocumentLike: true,
    scrollRoot: null,
    rootRect: null,
  };

  if (!(scrollRoot instanceof HTMLElement) || isDocumentLikeScrollRoot(scrollRoot)) {
    return fallbackViewport;
  }

  const rootHeight = Math.max(0, scrollRoot.clientHeight);
  if (!(rootHeight > 32)) {
    return fallbackViewport;
  }

  const top = Math.max(0, scrollRoot.scrollTop);
  return {
    top,
    bottom: top + rootHeight,
    center: top + rootHeight / 2,
    isDocumentLike: false,
    scrollRoot,
    rootRect: scrollRoot.getBoundingClientRect(),
  };
};

const getTimelineItemViewportBounds = (node, viewport) => {
  if (!(node instanceof HTMLElement) || !node.isConnected) {
    return null;
  }

  const rect = node.getBoundingClientRect();
  if (!(rect.height > 0)) {
    return null;
  }

  const rootRect = viewport.rootRect;
  if (
    viewport.isDocumentLike ||
    !rootRect ||
    !Number.isFinite(rootRect.top)
  ) {
    const top = rect.top + viewport.top;
    const bottom = rect.bottom + viewport.top;
    return {
      top,
      bottom,
      center: top + (bottom - top) / 2,
    };
  }

  const top = viewport.top + (rect.top - rootRect.top);
  const bottom = top + rect.height;
  return {
    top,
    bottom,
    center: top + rect.height / 2,
  };
};

const refreshTimelineItemViewportCache = (items, viewport = null) => {
  const safeItems = Array.isArray(items) ? items : [];
  if (safeItems.length === 0) {
    return false;
  }

  const metrics = viewport || getTimelineViewportMetrics();
  let measured = false;

  safeItems.forEach((item) => {
    const bounds = getTimelineItemViewportBounds(item?.node, metrics);
    if (!bounds) {
      if (item.key.startsWith("unit:")) {
        return;
      }
      item.viewportTop = Number.NaN;
      item.viewportBottom = Number.NaN;
      item.viewportCenter = Number.NaN;
      return;
    }

    measured = true;
    item.viewportTop = bounds.top;
    item.viewportBottom = bounds.bottom;
    item.viewportCenter = bounds.center;
  });

  return measured;
};

const resolveTimelineNearestIndexFromCache = (viewport) => {
  if (!viewport || timelineState.items.length === 0) {
    return -1;
  }

  let nearestVisibleIndex = -1;
  let nearestVisibleDistance = Number.POSITIVE_INFINITY;
  let nearestFallbackIndex = -1;
  let nearestFallbackDistance = Number.POSITIVE_INFINITY;

  timelineState.items.forEach((item, index) => {
    const top = Number(item?.viewportTop);
    const bottom = Number(item?.viewportBottom);
    const center = Number(item?.viewportCenter);
    if (!Number.isFinite(top) || !Number.isFinite(bottom) || !Number.isFinite(center)) {
      return;
    }

    const distance = Math.abs(center - viewport.center);
    const isVisible = bottom > viewport.top && top < viewport.bottom;

    if (isVisible) {
      if (distance < nearestVisibleDistance) {
        nearestVisibleDistance = distance;
        nearestVisibleIndex = index;
      }
      return;
    }

    if (distance < nearestFallbackDistance) {
      nearestFallbackDistance = distance;
      nearestFallbackIndex = index;
    }
  });

  return nearestVisibleIndex >= 0 ? nearestVisibleIndex : nearestFallbackIndex;
};

const syncTimelineActiveFromViewport = () => {
  if (isTimelineInteractionLocked()) {
    return true;
  }
  if (timelineState.items.length === 0) {
    return false;
  }

  const viewport = getTimelineViewportMetrics();
  let nextIndex = resolveTimelineNearestIndexFromCache(viewport);
  if (nextIndex < 0) {
    const measured = refreshTimelineItemViewportCache(timelineState.items, viewport);
    if (!measured) {
      return false;
    }
    nextIndex = resolveTimelineNearestIndexFromCache(viewport);
  }

  if (nextIndex >= 0 && nextIndex !== timelineState.activeIndex) {
    setTimelineActiveIndex(nextIndex);
  }
  return nextIndex >= 0;
};

const onTimelineWindowScroll = () => {
  if (document.hidden || document.visibilityState === "hidden") {
    return;
  }
  if (!timelineState.visible) {
    return;
  }
  if (isTimelineInteractionLocked()) {
    return;
  }
  if (timelineState.items.length === 0) {
    return;
  }
  if (timelineScrollTicking) {
    return;
  }
  timelineScrollTicking = true;
  requestAnimationFrame(() => {
    timelineScrollTicking = false;
    if (virtualCollapseScan || historyScan) return;
    const synced = syncTimelineActiveFromViewport();
    if (!synced) {
      scheduleTimelineRefresh();
    }
  });
};

const isDocumentLikeScrollRoot = (root) =>
  root === document.scrollingElement ||
  root === document.documentElement ||
  root === document.body;

const resolveTimelineScrollRoot = () => {
  const transcript = getChatGPTTranscript();
  const threadRoot = transcript?.closest("[data-thread-reading], [data-mcp-app-scroll-host]");
  if (threadRoot instanceof HTMLElement) {
    return threadRoot;
  }

  const explicitRoot = document.querySelector("[data-scroll-root]");
  if (explicitRoot instanceof HTMLElement) {
    return explicitRoot;
  }

  const main = document.querySelector("main");
  if (main instanceof HTMLElement) {
    const mainRoot = main.closest("[data-scroll-root]");
    if (mainRoot instanceof HTMLElement) {
      return mainRoot;
    }

    const firstMessage = main.querySelector("[data-message-author-role]");
    let current = transcript || firstMessage?.parentElement || main.parentElement;
    while (current instanceof HTMLElement && current !== document.body) {
      const style = window.getComputedStyle(current);
      const overflowY = style?.overflowY || "";
      const hasScrollableOverflow =
        overflowY === "auto" ||
        overflowY === "scroll" ||
        overflowY === "overlay";
      if (hasScrollableOverflow && current.scrollHeight > current.clientHeight + 24) {
        return current;
      }
      current = current.parentElement;
    }
  }

  if (document.scrollingElement instanceof HTMLElement) {
    return document.scrollingElement;
  }

  return null;
};

const getSidebarRightEdge = () => {
  const viewportWidth = window.innerWidth;
  const candidates = [];
  const selectors = [
    'aside',
    '[data-testid*="sidebar"]',
    'nav[aria-label]',
    '[class*="sidebar"]',
  ];

  selectors.forEach((selector) => {
    document.querySelectorAll(selector).forEach((element) => {
      if (!(element instanceof HTMLElement)) {
        return;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width < 40 || rect.height < window.innerHeight * 0.35) {
        return;
      }
      if (rect.left > viewportWidth * 0.5 || rect.right <= 0) {
        return;
      }
      candidates.push(rect.right);
    });
  });

  if (candidates.length === 0) {
    return 16;
  }
  return Math.max(...candidates);
};

const updateTimelinePosition = () => {
  const timeline = document.getElementById(TIMELINE_ID);
  if (!(timeline instanceof HTMLElement)) {
    return;
  }
  if (isTimelineInteractionLocked()) {
    return;
  }

  if (
    timelineState.manualPosition &&
    Number.isFinite(timelineState.manualPosition.left) &&
    Number.isFinite(timelineState.manualPosition.top)
  ) {
    const rect = timeline.getBoundingClientRect();
    const width = rect.width || timeline.offsetWidth || 64;
    const height = rect.height || timeline.offsetHeight || Math.round(window.innerHeight * 0.65);
    const maxLeft = Math.max(TIMELINE_DRAG_MARGIN, window.innerWidth - width - TIMELINE_DRAG_MARGIN);
    const maxTop = Math.max(TIMELINE_DRAG_MARGIN, window.innerHeight - height - TIMELINE_DRAG_MARGIN);
    const left = clampTimelineValue(
      Math.round(timelineState.manualPosition.left),
      TIMELINE_DRAG_MARGIN,
      maxLeft
    );
    const top = clampTimelineValue(
      Math.round(timelineState.manualPosition.top),
      TIMELINE_DRAG_MARGIN,
      maxTop
    );
    timeline.style.left = `${left}px`;
    timeline.style.top = `${top}px`;
    timeline.style.transform = "none";
    timelineState.manualPosition = { left, top };
    updateTimelineBubblePlacement();
    return;
  }

  const chatLeft = document.querySelector("main")?.getBoundingClientRect().left || 0;
  const rect = timeline.getBoundingClientRect();
  const width = rect.width || timeline.offsetWidth || 48;
  const height = rect.height || timeline.offsetHeight || Math.round(window.innerHeight * 0.65);
  const maxLeft = Math.max(8, window.innerWidth - width - 8);
  const railLeft = chatLeft > width ? chatLeft - width / 2 : getSidebarRightEdge() + 6;
  const left = clampTimelineValue(Math.round(railLeft), 8, maxLeft);
  const maxTop = Math.max(TIMELINE_DRAG_MARGIN, window.innerHeight - height - TIMELINE_DRAG_MARGIN);
  const top = clampTimelineValue(
    Math.round((window.innerHeight - height) / 2),
    TIMELINE_DRAG_MARGIN,
    maxTop
  );
  timeline.style.left = `${left}px`;
  timeline.style.top = `${top}px`;
  timeline.style.transform = "none";
  updateTimelineBubblePlacement();
};

const setTimelineManualPosition = (timeline, left, top, options = {}) => {
  if (!(timeline instanceof HTMLElement)) {
    return;
  }

  const { persist = true, updateBubble = true, bounds = null } = options;
  const rect = bounds ? null : timeline.getBoundingClientRect();
  const width = bounds?.width || rect?.width || timeline.offsetWidth || 64;
  const height = bounds?.height || rect?.height || timeline.offsetHeight || Math.round(window.innerHeight * 0.65);
  const maxLeft =
    bounds?.maxLeft || Math.max(TIMELINE_DRAG_MARGIN, window.innerWidth - width - TIMELINE_DRAG_MARGIN);
  const maxTop =
    bounds?.maxTop || Math.max(TIMELINE_DRAG_MARGIN, window.innerHeight - height - TIMELINE_DRAG_MARGIN);
  const nextLeft = clampTimelineValue(Math.round(left), TIMELINE_DRAG_MARGIN, maxLeft);
  const nextTop = clampTimelineValue(Math.round(top), TIMELINE_DRAG_MARGIN, maxTop);

  timeline.style.left = `${nextLeft}px`;
  timeline.style.top = `${nextTop}px`;
  timeline.style.transform = "none";

  timelineState.manualPosition = {
    left: nextLeft,
    top: nextTop,
  };

  if (persist) {
    saveTimelinePosition(timelineState.manualPosition);
  }
  if (updateBubble) {
    updateTimelineBubblePlacement();
  }
};

const enableTimelineDrag = (timeline) => {
  if (!(timeline instanceof HTMLElement) || timeline.dataset.dragEnabled === "1") {
    return;
  }

  const header = timeline.querySelector(".chatgpt-toolkit-timeline-header");
  if (!(header instanceof HTMLElement)) {
    return;
  }

  timeline.dataset.dragEnabled = "1";
  let isDragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let startTop = 0;
  let pendingLeft = 0;
  let pendingTop = 0;
  let dragBounds = null;
  let baseTransform = "";

  const dragController = createRafDragController(({ translateX, translateY, transform }) => {
    applyDragTransform(timeline, translateX, translateY, transform);
  });

  const onPointerMove = (event) => {
    if (!isDragging) {
      return;
    }

    const deltaX = event.clientX - startX;
    const deltaY = event.clientY - startY;

    if (!moved) {
      const distanceSquared = deltaX * deltaX + deltaY * deltaY;
      if (distanceSquared < TIMELINE_DRAG_THRESHOLD * TIMELINE_DRAG_THRESHOLD) {
        return;
      }
      moved = true;
      timelineState.dragging = true;
      timeline.classList.add("is-dragging");
      timeline.style.willChange = "transform";
      timeline.style.pointerEvents = "none";
      hideTimelinePreview();
      hideTimelineHint();
      document.documentElement.style.userSelect = "none";
    }

    if (!dragBounds) {
      return;
    }

    const nextLeft = clampTimelineValue(
      startLeft + deltaX,
      TIMELINE_DRAG_MARGIN,
      dragBounds.maxLeft
    );
    const nextTop = clampTimelineValue(
      startTop + deltaY,
      TIMELINE_DRAG_MARGIN,
      dragBounds.maxTop
    );
    pendingLeft = nextLeft;
    pendingTop = nextTop;
    dragController.schedule({
      translateX: nextLeft - startLeft,
      translateY: nextTop - startTop,
      transform: baseTransform,
    });
  };

  const stopDragging = (event) => {
    if (!isDragging) {
      return;
    }
    isDragging = false;
    timelineState.pointerDown = false;
    document.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("pointerup", stopDragging);
    document.removeEventListener("pointercancel", stopDragging);
    if (moved) {
      dragController.cancel();
      setTimelineManualPosition(timeline, pendingLeft, pendingTop, {
        persist: true,
        updateBubble: true,
        bounds: dragBounds,
      });
    } else {
      dragController.cancel();
      resetDragTransform(timeline, baseTransform);
    }

    timelineState.dragging = false;
    timeline.classList.remove("is-dragging");
    timeline.style.willChange = "";
    timeline.style.pointerEvents = "";
    document.documentElement.style.userSelect = "";
    dragBounds = null;
    baseTransform = "";
    moved = false;
    if (timelineState.refreshPending) {
      timelineState.refreshPending = false;
      scheduleTimelineRefresh();
    }
  };

  header.style.touchAction = "none";
  header.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    const rect = timeline.getBoundingClientRect();
    const width = rect.width || timeline.offsetWidth || 64;
    const height = rect.height || timeline.offsetHeight || Math.round(window.innerHeight * 0.65);
    dragBounds = {
      width,
      height,
      maxLeft: Math.max(TIMELINE_DRAG_MARGIN, window.innerWidth - width - TIMELINE_DRAG_MARGIN),
      maxTop: Math.max(TIMELINE_DRAG_MARGIN, window.innerHeight - height - TIMELINE_DRAG_MARGIN),
    };
    isDragging = true;
    timelineState.pointerDown = true;
    moved = false;
    startX = event.clientX;
    startY = event.clientY;
    startLeft = rect.left;
    startTop = rect.top;
    pendingLeft = rect.left;
    pendingTop = rect.top;
    hideTimelinePreview();
    hideTimelineHint();
    baseTransform = timeline.style.transform && timeline.style.transform !== "none"
      ? timeline.style.transform
      : "";
    resetDragTransform(timeline, baseTransform);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", stopDragging);
    document.addEventListener("pointercancel", stopDragging);
  });
};

const handleTimelineWheel = (event) => {
  const elements = getTimelineElements();
  const track = elements?.track;
  if (!(track instanceof HTMLElement)) {
    return;
  }
  const maxScrollTop = getTimelineTrackMaxScrollTop(track);
  // 仅在时间线有可滚动内容时阻止默认滚动
  if (maxScrollTop > 1) {
    event.preventDefault();
    event.stopPropagation();
  } else {
    return;
  }

  if (timelineState.items.length === 0) {
    showTimelineHint(state.isCollapsed ? t("timeline.hintRestore") : t("timeline.hintNoMore"));
    return;
  }

  const rawDelta = normalizeTimelineWheelDelta(event);
  if (rawDelta === 0) {
    return;
  }

  const delta = compressTimelineWheelDelta(rawDelta);
  if (delta === 0) {
    return;
  }

  const previousScrollTop = track.scrollTop;
  const nextScrollTop = clampTimelineValue(previousScrollTop + delta, 0, maxScrollTop);
  track.scrollTop = nextScrollTop;

  if (delta < 0 && previousScrollTop <= 0 && nextScrollTop <= 0) {
    showTimelineHint(state.isCollapsed ? t("timeline.hintRestore") : t("timeline.hintNoMore"));
  }
};

const handleTimelineClick = (event) => {
  const target = event.target;
  const nodeButton =
    target instanceof Element
      ? target.closest("[data-timeline-index]")
      : target instanceof Node && target.parentElement
        ? target.parentElement.closest("[data-timeline-index]")
        : null;

  if (!(nodeButton instanceof HTMLElement)) {
    return;
  }

  const index = Number(nodeButton.dataset.timelineIndex);
  if (Number.isNaN(index)) {
    return;
  }

  setTimelineActiveIndex(index, { scrollToMessage: true });
};

const resolveTimelineNodeIndex = (target) => {
  const nodeButton =
    target instanceof Element
      ? target.closest("[data-timeline-index]")
      : target instanceof Node && target.parentElement
        ? target.parentElement.closest("[data-timeline-index]")
        : null;

  if (!(nodeButton instanceof HTMLElement)) {
    return -1;
  }

  const index = Number(nodeButton.dataset.timelineIndex);
  return Number.isNaN(index) ? -1 : index;
};

const handleTimelineMouseMove = (event) => {
  const timeline = document.getElementById(TIMELINE_ID);
  if (timeline instanceof HTMLElement && timeline.classList.contains("is-dragging")) {
    return;
  }

  const index = resolveTimelineNodeIndex(event.target);
  if (index < 0) {
    hideTimelinePreview();
    return;
  }
  if (index === timelineState.hoverIndex) {
    return;
  }
  showTimelinePreview(index);
};

const handleTimelineMouseLeave = () => {
  hideTimelinePreview();
};

const clearTimelineRefreshTimer = () => {
  if (timelineRefreshTimer) {
    clearTimeout(timelineRefreshTimer);
    timelineRefreshTimer = null;
  }
};

const setTimelineScrollListenerEnabled = (enabled) => {
  if (enabled && (document.hidden || document.visibilityState === "hidden")) {
    enabled = false;
  }

  if (enabled) {
    const nextRoot = resolveTimelineScrollRoot();
    if (timelineBoundScrollRoot && timelineBoundScrollRoot !== nextRoot) {
      timelineBoundScrollRoot.removeEventListener("scroll", onTimelineWindowScroll);
      timelineBoundScrollRoot = null;
    }

    const bindWindowFallback =
      !(nextRoot instanceof HTMLElement) || isDocumentLikeScrollRoot(nextRoot);

    if (!bindWindowFallback && nextRoot instanceof HTMLElement && timelineBoundScrollRoot !== nextRoot) {
      nextRoot.addEventListener("scroll", onTimelineWindowScroll, { passive: true });
      timelineBoundScrollRoot = nextRoot;
    } else if (bindWindowFallback && timelineBoundScrollRoot) {
      timelineBoundScrollRoot.removeEventListener("scroll", onTimelineWindowScroll);
      timelineBoundScrollRoot = null;
    }

    if (bindWindowFallback && !timelineWindowScrollBound) {
      window.addEventListener("scroll", onTimelineWindowScroll, { passive: true });
      timelineWindowScrollBound = true;
    } else if (!bindWindowFallback && timelineWindowScrollBound) {
      window.removeEventListener("scroll", onTimelineWindowScroll);
      timelineWindowScrollBound = false;
    }

    timelineScrollListenerAdded = timelineWindowScrollBound || timelineBoundScrollRoot instanceof HTMLElement;
    return;
  }

  if (!timelineScrollListenerAdded) {
    if (timelineBoundScrollRoot) {
      timelineBoundScrollRoot.removeEventListener("scroll", onTimelineWindowScroll);
      timelineBoundScrollRoot = null;
    }
    if (timelineWindowScrollBound) {
      window.removeEventListener("scroll", onTimelineWindowScroll);
      timelineWindowScrollBound = false;
    }
    timelineScrollListenerAdded = false;
    return;
  }

  if (timelineWindowScrollBound) {
    window.removeEventListener("scroll", onTimelineWindowScroll);
    timelineWindowScrollBound = false;
  }
  if (timelineBoundScrollRoot) {
    timelineBoundScrollRoot.removeEventListener("scroll", onTimelineWindowScroll);
    timelineBoundScrollRoot = null;
  }
  timelineScrollListenerAdded = false;
  timelineScrollTicking = false;
};

const destroyTimeline = () => {
  clearTimelineRefreshTimer();
  if (timelineHintTimer) {
    clearTimeout(timelineHintTimer);
    timelineHintTimer = null;
  }
  if (timelineHighlightTimer) {
    clearTimeout(timelineHighlightTimer);
    timelineHighlightTimer = null;
  }

  document
    .querySelectorAll(".chatgpt-toolkit-timeline-target")
    .forEach((node) => node.classList.remove("chatgpt-toolkit-timeline-target"));

  const timeline = document.getElementById(TIMELINE_ID);
  if (timeline instanceof HTMLElement) {
    timeline.remove();
  }

  setTimelineScrollListenerEnabled(false);
  timelinePendingJump = null;
  timelineHighlightedNode = null;
  timelineState.items = [];
  timelineState.sourceNodes = [];
  timelineState.sourceSignature = "";
  timelineState.totalUserCount = 0;
  timelineState.activeIndex = -1;
  timelineState.hoverIndex = -1;
  timelineState.signature = "";
  timelineState.contentHeight = 0;
  timelineState.rendered = false;
  timelineState.refreshPending = false;
};

const updateTimelineCount = (currentNodeOrder, totalCount) => {
  const elements = getTimelineElements();
  const count = elements?.count;
  if (!(count instanceof HTMLElement)) {
    return;
  }
  const current = Number.isFinite(currentNodeOrder) ? Math.max(0, Math.trunc(currentNodeOrder)) : 0;
  const total = Number.isFinite(totalCount) ? Math.max(0, Math.trunc(totalCount)) : 0;
  count.textContent = `${current}/${total}`;
  const label = t(getChatGPTTranscript() ? "timeline.indexedCountAria" : "timeline.countAria", { current, total });
  count.setAttribute("aria-label", label);
  count.title = label;
};

const updateTimelineToggleButton = () => {
  const button = document.querySelector(`#${TOOLKIT_ID} [data-action="timeline-toggle"]`);
  if (!(button instanceof HTMLButtonElement)) {
    return;
  }
  if (timelineState.visible) {
    button.textContent = t("toolbar.timelineHide");
    button.setAttribute("aria-label", t("toolbar.timelineHide"));
  } else {
    button.textContent = t("toolbar.timelineShow");
    button.setAttribute("aria-label", t("toolbar.timelineShow"));
  }
};

const refreshTimelineLocalization = () => {
  const timeline = document.getElementById(TIMELINE_ID);
  if (!(timeline instanceof HTMLElement)) {
    updateTimelineToggleButton();
    return;
  }

  timeline.setAttribute("aria-label", t("timeline.ariaLabel"));

  const title = timeline.querySelector(".chatgpt-toolkit-timeline-title");
  if (title instanceof HTMLElement) {
    title.textContent = t("timeline.title");
  }

  updateTimelineToggleButton();

  const currentItem = timelineState.items[timelineState.activeIndex];
  updateTimelineCount(currentItem?.order || 0, timelineState.totalUserCount);

  const nodes = timeline.querySelectorAll(".chatgpt-toolkit-timeline-node");
  nodes.forEach((node) => {
    if (!(node instanceof HTMLElement)) {
      return;
    }
    const index = Number(node.dataset.timelineIndex);
    if (Number.isNaN(index)) {
      return;
    }
    const item = timelineState.items[index];
    node.setAttribute("aria-label", t("timeline.jumpAria", { index: item?.order || index + 1 }));
  });

  hideTimelinePreview();
  hideTimelineHint();
};

const setTimelineVisibility = (visible, options = {}) => {
  const { persist = true } = options;
  timelineState.visible = !!visible;
  if (persist) {
    saveTimelineVisibility(timelineState.visible);
  }
  updateTimelineToggleButton();

  const timeline = document.getElementById(TIMELINE_ID);
  if (timeline instanceof HTMLElement) {
    timeline.classList.toggle("is-hidden", !timelineState.visible);
  }

  if (!timelineState.visible) {
    destroyTimeline();
    return;
  }

  renderTimeline();
};

const toggleTimelineVisibility = () => {
  setTimelineVisibility(!timelineState.visible, { persist: true });
};

const ensureTimeline = () => {
  if (!timelineState.visible) {
    return null;
  }

  const existingTimeline = document.getElementById(TIMELINE_ID);
  if (existingTimeline) {
    const existingTrack = existingTimeline.querySelector(`#${TIMELINE_TRACK_ID}`);
    ensureTimelineTrackContent(existingTrack);
    const existingCount = existingTimeline.querySelector(`#${TIMELINE_COUNT_ID}`);
    if (!(existingCount instanceof HTMLElement)) {
      const panel = existingTimeline.querySelector(".chatgpt-toolkit-timeline-panel");
      if (panel instanceof HTMLElement) {
        let header = panel.querySelector(".chatgpt-toolkit-timeline-header");
        if (!(header instanceof HTMLElement)) {
          header = document.createElement("div");
          header.className = "chatgpt-toolkit-timeline-header";
          const existingTitle = panel.querySelector(".chatgpt-toolkit-timeline-title");
          if (existingTitle instanceof HTMLElement) {
            header.appendChild(existingTitle);
          } else {
            const title = document.createElement("span");
            title.className = "chatgpt-toolkit-timeline-title";
            title.textContent = t("timeline.title");
            header.appendChild(title);
          }
          panel.prepend(header);
        }
        const count = document.createElement("span");
        count.id = TIMELINE_COUNT_ID;
        count.className = "chatgpt-toolkit-timeline-count";
        count.textContent = "0/0";
        header.appendChild(count);
      }
    }
    existingTimeline.setAttribute("aria-label", t("timeline.ariaLabel"));
    existingTimeline.classList.toggle("is-hidden", !timelineState.visible);
    enableTimelineDrag(existingTimeline);
    updateTimelinePosition();
    setTimelineScrollListenerEnabled(true);
    return existingTimeline;
  }

  if (!document.body) {
    return null;
  }

  const timeline = document.createElement("section");
  timeline.id = TIMELINE_ID;
  timeline.className = "chatgpt-toolkit-timeline is-empty";
  if (!timelineState.visible) {
    timeline.classList.add("is-hidden");
  }
  timeline.setAttribute("aria-label", t("timeline.ariaLabel"));
  timeline.innerHTML = `
    <div class="chatgpt-toolkit-timeline-panel">
      <div class="chatgpt-toolkit-timeline-header">
        <span class="chatgpt-toolkit-timeline-title">${t("timeline.title")}</span>
        <span id="${TIMELINE_COUNT_ID}" class="chatgpt-toolkit-timeline-count">0/0</span>
      </div>
      <div id="${TIMELINE_TRACK_ID}" class="chatgpt-toolkit-timeline-track">
        <div class="${TIMELINE_CONTENT_CLASS}"></div>
      </div>
    </div>
    <div id="${TIMELINE_PREVIEW_ID}" class="chatgpt-toolkit-timeline-preview"></div>
    <div id="${TIMELINE_HINT_ID}" class="chatgpt-toolkit-timeline-hint"></div>
  `;

  timeline.addEventListener("wheel", handleTimelineWheel, { passive: false });
  timeline.addEventListener("click", handleTimelineClick);
  timeline.addEventListener("mousemove", handleTimelineMouseMove);
  timeline.addEventListener("mouseleave", handleTimelineMouseLeave);
  timeline.addEventListener("focusin", (event) => showTimelinePreview(resolveTimelineNodeIndex(event.target)));
  timeline.addEventListener("focusout", hideTimelinePreview);

  setTimelineScrollListenerEnabled(true);
  document.body.appendChild(timeline);
  enableTimelineDrag(timeline);
  updateTimelinePosition();
  syncToolkitTheme();
  return timeline;
};

const renderTimeline = () => {
  updateTimelineToggleButton();
  if (document.hidden || document.visibilityState === "hidden") {
    markTimelineRefreshPending();
    setTimelineScrollListenerEnabled(false);
    return;
  }
  if (!timelineState.visible) {
    destroyTimeline();
    return;
  }

  const conversationChanged = ensureConversationState();
  if (conversationChanged) {
    timelinePendingJump = null;
    document.getElementById(TIMELINE_ID)?.classList.add("is-empty");
    timelineState.activeIndex = -1;
    updateTimelineCount(0, 0);
    hideTimelinePreview();
    hideTimelineHint();
    scheduleTimelineRefresh();
    return;
  }
  if (isTimelineInteractionLocked() || virtualCollapseScan || historyScan) {
    markTimelineRefreshPending();
    return;
  }
  timelineState.refreshPending = false;
  // 标记正在渲染，防止 MutationObserver 循环触发
  window.__toolkitIsRendering = true;
  try {
  const timeline = ensureTimeline();
  if (!timeline) {
    return;
  }
  timeline.classList.toggle("is-hidden", !timelineState.visible);
  if (!timelineState.visible) {
    destroyTimeline();
    return;
  }

  const elements = getTimelineElements();
  const track = elements?.track;
  const content = elements?.content || ensureTimelineTrackContent(track);
  if (!(track instanceof HTMLElement) || !(content instanceof HTMLElement)) {
    return;
  }
  if (track.clientHeight <= 0) {
    scheduleTimelineRefresh();
    return;
  }

  const previousScrollTop = track.scrollTop;
  const previousMaxScroll = Math.max(0, track.scrollHeight - track.clientHeight);
  const previousItems = timelineState.items;
  const previousActiveKey = previousItems[timelineState.activeIndex]?.key || null;
  const previousHoverKey = previousItems[timelineState.hoverIndex]?.key || null;
  const transcript = getChatGPTTranscript();
  const sourceNodes = getTimelineSourceNodes(transcript);
  const sourceSignature = transcript ? "" : buildTimelineSourceSignature(sourceNodes);
  const sourceStable = !transcript && timelineState.rendered && isSameTimelineSource(sourceNodes, sourceSignature);

  const timelineData = transcript ? getVirtualizedTimelineData(sourceNodes) :
    sourceStable ? null : buildTimelineItemsFromSourceNodes(sourceNodes);
  const nextItems = sourceStable ? timelineState.items : timelineData.items;
  const totalUserCount = sourceStable ? sourceNodes.length : timelineData.totalUserCount;
  const nextSignature = sourceStable ? timelineState.signature : buildTimelineSignature(nextItems);
  const contentHeight = calculateTimelineContentHeight(track.clientHeight, nextItems.length);
  content.style.height = `${contentHeight}px`;
  const shouldRebuild =
    !timelineState.rendered ||
    (!transcript && !sourceStable) ||
    timelineState.signature !== nextSignature ||
    timelineState.contentHeight !== contentHeight;

  if (shouldRebuild) {
    syncTimelineNodeButtons(content, nextItems, contentHeight);

    const nextMaxScroll = Math.max(0, contentHeight - track.clientHeight);
    if (nextMaxScroll > 0) {
      if (previousMaxScroll > 0) {
        const scrollRatio = previousScrollTop / previousMaxScroll;
        track.scrollTop = clampTimelineValue(scrollRatio * nextMaxScroll, 0, nextMaxScroll);
      } else {
        track.scrollTop = nextMaxScroll;
      }
    } else {
      track.scrollTop = 0;
    }
  }

  timelineState.items = nextItems;
  timelineState.sourceNodes = sourceNodes;
  timelineState.sourceSignature = sourceSignature;
  timelineState.totalUserCount = totalUserCount;
  timelineState.signature = nextSignature;
  timelineState.contentHeight = contentHeight;
  timelineState.rendered = true;
  refreshTimelineItemViewportCache(timelineState.items);

  timeline.classList.toggle("is-empty", nextItems.length === 0);
  if (nextItems.length === 0) {
    timelineState.activeIndex = -1;
    track.scrollTop = 0;
    updateTimelineCount(0, timelineState.totalUserCount);
    hideTimelinePreview();
    return;
  }

  let nextActiveIndex = previousActiveKey
    ? timelineState.items.findIndex((item) => item.key === previousActiveKey)
    : -1;
  if (nextActiveIndex < 0) {
    nextActiveIndex = timelineState.items.length - 1;
  }
  setTimelineActiveIndex(nextActiveIndex);
  syncTimelineActiveFromViewport();

  if (previousHoverKey) {
    const nextHoverIndex = timelineState.items.findIndex((item) => item.key === previousHoverKey);
    if (nextHoverIndex >= 0) {
      showTimelinePreview(nextHoverIndex);
    } else {
      hideTimelinePreview();
    }
  }
  } finally {
    window.__toolkitIsRendering = false;
  }
};

const scheduleTimelineRefresh = () => {
  if (document.hidden || document.visibilityState === "hidden") {
    clearTimelineRefreshTimer();
    markTimelineRefreshPending();
    return;
  }
  if (!timelineState.visible) {
    clearTimelineRefreshTimer();
    return;
  }
  if (isTimelineInteractionLocked()) {
    markTimelineRefreshPending();
    return;
  }
  if (timelineRefreshTimer) {
    return;
  }
  timelineRefreshTimer = setTimeout(() => {
    timelineRefreshTimer = null;
    if (isTimelineInteractionLocked()) {
      markTimelineRefreshPending();
      return;
    }
    renderTimeline();
  }, 120);
};
