/*
 * User-initiated history traversal. Uses the conversation's own virtual list.
 * Inspired by the shared, bounded index in GPT-Conversation-Toolkit bca00ba.
 */
let historyScan = null;
let historyMessages = new Map();
let historyComplete = false;

const walkVirtualizedConversation = async (scan, onPage) => {
  const { root, transcript, conversation } = scan;
  let top = Math.max(0, root.scrollHeight - root.clientHeight);
  const deadline = Date.now() + 8500;
  for (let step = 0; step < 170 && Date.now() < deadline && !scan.canceled; step += 1) {
    if (step || Math.abs(root.scrollTop - top) > 1) {
      root.scrollTo({ top, behavior: "instant" });
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    if (scan.canceled || conversation !== getConversationKey() ||
        !root.isConnected || transcript !== getChatGPTTranscript()) return false;

    const viewport = getTimelineViewportMetrics(root);
    const entries = collectVirtualizedUsers(getTimelineSourceNodes(transcript), viewport);
    const stop = onPage(entries, viewport);
    const atStart = root.scrollTop <= 1;
    if (stop || atStart) return atStart;
    const earliest = Math.min(viewport.top, ...Array.from(entries.values(), entry => entry.viewportTop));
    top = Math.max(0, Math.min(viewport.top - root.clientHeight * 0.8, earliest - root.clientHeight * 0.6));
    if (top >= root.scrollTop - 1) return false;
  }
  return false;
};

const recordTimelineEntries = (entries, into = timelineState.indexedUsers) => {
  entries.forEach(({ node, ...entry }, key) => {
    if (key.startsWith("unit:")) into.set(key, entry);
  });
};

const resetHistoryIndex = () => {
  if (historyScan) historyScan.canceled = true;
  historyMessages = new Map();
  historyComplete = false;
};

const mergeConversationHistory = (nodes, { includeFolded = false } = {}) => {
  const modern = Boolean(getChatGPTTranscript());
  const fold = includeFolded ? null : state.virtualCollapse;
  const indexed = new Map(modern ? [...historyMessages].filter(([, item]) => !fold || item.top >= fold.top - 1) : []);
  const viewport = modern && indexed.size ? getTimelineViewportMetrics() : null;
  const mounted = nodes.map((node, index) => {
    const anchor = getReadingAnchor(node, viewport);
    if (anchor.key) indexed.delete(anchor.key);
    return {
      node, anchor, role: detectRole(node),
      top: viewport ? getTimelineItemViewportBounds(node, viewport)?.top ?? Infinity : index,
    };
  });
  const entries = [...indexed.values(), ...mounted];
  return indexed.size ? entries.sort((a, b) => a.top - b.top) : entries;
};

const toggleHistoryScan = async () => {
  if (historyScan) {
    historyScan.canceled = true;
    return;
  }
  ensureConversationState();
  if (state.isCollapsed || virtualCollapseScan) {
    updateStatusByKey("status.searchRestoreFirst");
    return;
  }
  const transcript = getChatGPTTranscript();
  const root = resolveTimelineScrollRoot();
  if (!transcript || !root) {
    updateStatusByKey("status.historyNotNeeded");
    return;
  }

  const scan = { transcript, root, conversation: state.conversationKey, originalTop: root.scrollTop, canceled: false };
  historyScan = scan;
  const button = document.querySelector('#' + TOOLKIT_ID + ' [data-action="history-scan"]');
  if (button) {
    button.dataset.toolkitLabel = "toolbar.historyCancel";
    button.textContent = t("toolbar.historyCancel");
  }
  updateStatusByKey("status.historyScanning", "info", { count: 0 });
  const captured = new Map();
  const turns = new Map();
  let chars = 0;
  let limited = false;
  let reachedStart = false;
  try {
    reachedStart = await walkVirtualizedConversation(scan, (entries, viewport) => {
      recordTimelineEntries(entries, turns);
      for (const node of getReadableMessageNodes()) {
        const anchor = getReadingAnchor(node, viewport);
        if (!anchor.key || captured.has(anchor.key)) continue;
        const bounds = getTimelineItemViewportBounds(node, viewport);
        if (!bounds) continue;
        const text = (node.innerText || node.textContent).trim();
        if (!text) continue;
        const markdown = renderMarkdownMessage(node).trim();
        if (captured.size >= 1200 || chars + text.length + markdown.length > 2_000_000) {
          limited = true;
          break;
        }
        chars += text.length + markdown.length;
        const role = detectRole(node);
        const headings = role === "assistant"
          ? getReplyHeadings(node).map(heading => heading.textContent.trim()) : [];
        captured.set(anchor.key, { anchor, top: bounds.top, role, text, markdown, headings });
      }
      updateStatusByKey("status.historyScanning", "info", { count: turns.size });
      return limited;
    });
  } finally {
    historyScan = null;
    if (button) {
      button.dataset.toolkitLabel = "toolbar.historyLoad";
      button.textContent = t("toolbar.historyLoad");
    }
    if (getConversationKey() === scan.conversation && root.isConnected && getChatGPTTranscript() === transcript) {
      const complete = reachedStart && !limited && !scan.canceled;
      if (complete || (!historyComplete && captured.size >= historyMessages.size)) {
        historyMessages = captured;
        historyComplete = complete;
      }
      if (complete && turns.size) timelineState.indexedUsers = turns;
      else turns.forEach((entry, key) => timelineState.indexedUsers.set(key, entry));
      root.scrollTo({ top: scan.originalTop, behavior: "instant" });
      timelineState.rendered = false;
      renderTimeline();
      scheduleTimelineRefresh();
      const key = scan.canceled ? "status.historyCanceled" : complete ? "status.historyReady" : "status.historyPartial";
      const activeQuery = state.searchQuery;
      if (activeQuery) performSearch(activeQuery, { jump: false });
      updateStatusByKey(key, complete ? "success" : "info", { count: timelineState.indexedUsers.size });
    } else {
      scheduleTimelineRefresh();
    }
  }
};

