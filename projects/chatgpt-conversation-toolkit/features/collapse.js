/**
 * ChatGPT Conversation Toolkit - Conversation collapse
 */
let virtualCollapseScan = null;
const COLLAPSE_AUTO_APPLY_DELAY_MS = 180;
const COLLAPSE_ARCHIVE_CHECK_DELAY_MS = 240;
const COLLAPSE_ARCHIVE_CHECK_RETRIES = 6;
const COLLAPSE_ARCHIVE_TRIGGER_WINDOW_MS = 2200;
const COLLAPSE_ARCHIVE_ACTION_TEXTS = ["archive", "归档"];

const normalizeCollapseMemorySnapshot = (snapshot) => {
  const rawEntries = snapshot?.entries && typeof snapshot.entries === "object" ? snapshot.entries : {};
  const now = Date.now();
  const entries = {};

  Object.entries(rawEntries).forEach(([conversationKey, entry]) => {
    if (typeof conversationKey !== "string" || !conversationKey || !entry || typeof entry !== "object") {
      return;
    }

    const lastOpenedAt = Number(entry.lastOpenedAt);
    const updatedAt = Number(entry.updatedAt);
    const effectiveLastOpenedAt = Number.isFinite(lastOpenedAt)
      ? lastOpenedAt
      : Number.isFinite(updatedAt)
        ? updatedAt
        : 0;

    if (!effectiveLastOpenedAt || now - effectiveLastOpenedAt > COLLAPSE_MEMORY_RETENTION_MS) {
      return;
    }

    entries[conversationKey] = {
      enabled: entry.enabled !== false,
      lastOpenedAt: effectiveLastOpenedAt,
      updatedAt: Number.isFinite(updatedAt) ? updatedAt : effectiveLastOpenedAt,
    };
  });

  return {
    version: 1,
    entries,
  };
};

const buildCollapseMemorySnapshot = () => ({
  version: 1,
  entries: { ...collapseMemoryState.entries },
});

const setCollapseMemorySnapshot = (snapshot) => {
  const normalized = normalizeCollapseMemorySnapshot(snapshot);
  collapseMemoryState.entries = normalized.entries;
  collapseMemoryState.loaded = true;
  return normalized;
};

const hydrateCollapseMemory = () => {
  if (collapseMemoryState.loaded) {
    return;
  }
  setCollapseMemorySnapshot(loadCollapseMemorySnapshot());
};

const persistCollapseMemory = () => {
  if (!collapseMemoryState.loaded) {
    return;
  }
  saveCollapseMemorySnapshot(buildCollapseMemorySnapshot());
};

const pruneCollapseMemoryEntries = (now = Date.now()) => {
  hydrateCollapseMemory();

  let changed = false;
  Object.entries(collapseMemoryState.entries).forEach(([conversationKey, entry]) => {
    const lastOpenedAt = Number(entry?.lastOpenedAt);
    if (!Number.isFinite(lastOpenedAt) || now - lastOpenedAt > COLLAPSE_MEMORY_RETENTION_MS) {
      delete collapseMemoryState.entries[conversationKey];
      changed = true;
    }
  });

  if (changed) {
    persistCollapseMemory();
  }

  return changed;
};

const hydrateCollapseMemoryFromExtension = async () => {
  const extensionSnapshot = await loadCollapseMemorySnapshotFromExtension();
  if (!extensionSnapshot) {
    return;
  }

  const currentSerialized = JSON.stringify(buildCollapseMemorySnapshot());
  const nextNormalized = normalizeCollapseMemorySnapshot(extensionSnapshot);
  const nextSerialized = JSON.stringify(nextNormalized);

  if (currentSerialized === nextSerialized) {
    return;
  }

  setCollapseMemorySnapshot(nextNormalized);
  persistCollapseMemory();
  syncCollapseMemoryForCurrentConversation({ triggerAuto: true, forceAuto: true });
};

const getCollapseMemoryEntry = (conversationKey) =>
  conversationKey && collapseMemoryState.entries[conversationKey]
    ? collapseMemoryState.entries[conversationKey]
    : null;

const isConversationCollapseRemembered = (conversationKey) =>
  Boolean(getCollapseMemoryEntry(conversationKey)?.enabled);

const syncCollapseMemoryUi = () => {
  if (typeof refreshCollapseMemoryIndicator === "function") {
    refreshCollapseMemoryIndicator();
  }
};

const clearCollapseMemoryAutoApplyTimer = () => {
  if (collapseMemoryAutoApplyTimer) {
    clearTimeout(collapseMemoryAutoApplyTimer);
    collapseMemoryAutoApplyTimer = null;
  }
};

const clearCollapseMemoryReoptimizeTimer = () => {
  if (collapseMemoryReoptimizeTimer) {
    clearTimeout(collapseMemoryReoptimizeTimer);
    collapseMemoryReoptimizeTimer = null;
  }
};

const rememberConversationCollapseState = (conversationKey, now = Date.now()) => {
  if (!conversationKey) {
    return false;
  }

  hydrateCollapseMemory();
  pruneCollapseMemoryEntries(now);
  collapseMemoryState.entries[conversationKey] = {
    enabled: true,
    lastOpenedAt: now,
    updatedAt: now,
  };
  persistCollapseMemory();
  if (conversationKey === state.conversationKey) {
    syncCollapseMemoryUi();
  }
  return true;
};

const touchConversationCollapseState = (conversationKey, now = Date.now()) => {
  const entry = getCollapseMemoryEntry(conversationKey);
  if (!entry) {
    return false;
  }

  entry.lastOpenedAt = now;
  entry.updatedAt = now;
  persistCollapseMemory();
  return true;
};

const clearConversationCollapseMemory = (conversationKey) => {
  if (!conversationKey || !collapseMemoryState.entries[conversationKey]) {
    return false;
  }

  delete collapseMemoryState.entries[conversationKey];
  if (collapseMemoryState.pendingAutoConversationKey === conversationKey) {
    collapseMemoryState.pendingAutoConversationKey = "";
    clearCollapseMemoryAutoApplyTimer();
  }
  clearCollapseMemoryReoptimizeTimer();
  persistCollapseMemory();
  if (conversationKey === state.conversationKey) {
    syncCollapseMemoryUi();
  }
  return true;
};

const getSidebarConversationItemByKey = (conversationKey) => {
  if (!conversationKey) {
    return null;
  }

  const items = Array.from(
    document.querySelectorAll('#history a[data-sidebar-item="true"][href*="/c/"]'),
  );
  return (
    items.find((item) => {
      if (!(item instanceof HTMLAnchorElement)) {
        return false;
      }
      const href = item.getAttribute("href") || "";
      const matched = href.match(/\/c\/([^/?#]+)/);
      return matched?.[1] === conversationKey;
    }) || null
  );
};

const getConversationKeyFromOptionsTrigger = (element) => {
  if (!(element instanceof Element)) {
    return "";
  }

  const directKey = element.getAttribute("data-conversation-options-trigger");
  if (directKey) {
    return directKey;
  }

  const sidebarItem = element.closest('a[data-sidebar-item="true"][href*="/c/"]');
  if (!(sidebarItem instanceof HTMLAnchorElement)) {
    return "";
  }

  const href = sidebarItem.getAttribute("href") || "";
  const matched = href.match(/\/c\/([^/?#]+)/);
  return matched?.[1] || "";
};

const normalizeArchiveActionText = (value) =>
  (value || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const isArchiveActionElement = (element) => {
  if (!(element instanceof Element)) {
    return false;
  }

  const candidate = element.closest("button, [role='menuitem'], [role='button']");
  if (!(candidate instanceof HTMLElement)) {
    return false;
  }

  const text = normalizeArchiveActionText(
    `${candidate.textContent || ""} ${candidate.getAttribute("aria-label") || ""}`,
  );
  return COLLAPSE_ARCHIVE_ACTION_TEXTS.some((keyword) => text.includes(keyword));
};

const confirmArchivedConversationCleanup = (
  conversationKey,
  remainingAttempts = COLLAPSE_ARCHIVE_CHECK_RETRIES,
) => {
  if (!conversationKey) {
    return;
  }

  if (collapseMemoryArchiveCheckTimer) {
    clearTimeout(collapseMemoryArchiveCheckTimer);
    collapseMemoryArchiveCheckTimer = null;
  }

  collapseMemoryArchiveCheckTimer = setTimeout(() => {
    collapseMemoryArchiveCheckTimer = null;

    const currentConversationKey = getConversationKey();
    const sidebarItem = getSidebarConversationItemByKey(conversationKey);
    const archived =
      currentConversationKey !== conversationKey || !(sidebarItem instanceof HTMLAnchorElement);

    if (archived) {
      clearConversationCollapseMemory(conversationKey);
      return;
    }

    if (remainingAttempts > 0) {
      confirmArchivedConversationCleanup(conversationKey, remainingAttempts - 1);
    }
  }, COLLAPSE_ARCHIVE_CHECK_DELAY_MS);
};

const attemptAutoCollapseRememberedConversation = () => {
  collapseMemoryAutoApplyTimer = null;
  ensureConversationState();
  hydrateCollapseMemory();
  pruneCollapseMemoryEntries();

  const conversationKey = state.conversationKey;
  if (!conversationKey || collapseMemoryState.pendingAutoConversationKey !== conversationKey) {
    return;
  }

  if (!isConversationCollapseRemembered(conversationKey) || state.isCollapsed) {
    collapseMemoryState.pendingAutoConversationKey = "";
    return;
  }

  if (getChatGPTTranscript()) {
    collapseMemoryState.pendingAutoConversationKey = "";
    return;
  }
  const nodes = getMessageNodes();
  if (nodes.length === 0) {
    return;
  }

  if (nodes.length <= state.keepLatest) {
    collapseMemoryState.pendingAutoConversationKey = "";
    return;
  }

  collapseOldMessages({
    rememberState: true,
    updateStatus: false,
  });
  collapseMemoryState.pendingAutoConversationKey = "";
};

const scheduleAutoCollapseForConversation = (conversationKey) => {
  if (!conversationKey || !isConversationCollapseRemembered(conversationKey)) {
    return;
  }

  collapseMemoryState.pendingAutoConversationKey = conversationKey;
  if (collapseMemoryAutoApplyTimer) {
    return;
  }

  collapseMemoryAutoApplyTimer = setTimeout(() => {
    attemptAutoCollapseRememberedConversation();
  }, COLLAPSE_AUTO_APPLY_DELAY_MS);
};

const shouldAutoReoptimizeCurrentConversation = (conversationKey = state.conversationKey) => {
  if (!conversationKey || state.virtualCollapse || !state.isCollapsed || !isConversationCollapseRemembered(conversationKey)) {
    return false;
  }

  return getMessageNodes().length >= state.keepLatest + COLLAPSE_AUTO_REOPTIMIZE_BUFFER;
};

const attemptAutoReoptimizeCurrentConversation = () => {
  collapseMemoryReoptimizeTimer = null;
  ensureConversationState();
  hydrateCollapseMemory();
  pruneCollapseMemoryEntries();

  const conversationKey = state.conversationKey;
  if (!shouldAutoReoptimizeCurrentConversation(conversationKey)) {
    return;
  }

  collapseOldMessages({
    rememberState: true,
    updateStatus: false,
  });
};

const scheduleAutoReoptimizeCurrentConversation = () => {
  if (!shouldAutoReoptimizeCurrentConversation()) {
    clearCollapseMemoryReoptimizeTimer();
    return;
  }

  if (collapseMemoryReoptimizeTimer) {
    return;
  }

  collapseMemoryReoptimizeTimer = setTimeout(() => {
    attemptAutoReoptimizeCurrentConversation();
  }, COLLAPSE_AUTO_REOPTIMIZE_DELAY_MS);
};

const syncCollapseMemoryForCurrentConversation = (options = {}) => {
  const { triggerAuto = false, forceAuto = false } = options;

  ensureConversationState();
  hydrateCollapseMemory();
  pruneCollapseMemoryEntries();

  const conversationKey = state.conversationKey;
  const conversationChanged = collapseMemoryState.currentConversationKey !== conversationKey;

  if (conversationChanged) {
    collapseMemoryState.currentConversationKey = conversationKey || "";
    collapseMemoryState.pendingAutoConversationKey = "";
    clearCollapseMemoryAutoApplyTimer();
    clearCollapseMemoryReoptimizeTimer();
  }

  if (!conversationKey) {
    syncCollapseMemoryUi();
    return;
  }

  const remembered = isConversationCollapseRemembered(conversationKey);
  if (conversationChanged && remembered) {
    touchConversationCollapseState(conversationKey);
  }

  const shouldScheduleAuto =
    triggerAuto &&
    remembered &&
    (conversationChanged ||
      forceAuto ||
      collapseMemoryState.pendingAutoConversationKey === conversationKey);

  if (shouldScheduleAuto) {
    scheduleAutoCollapseForConversation(conversationKey);
  }

  scheduleAutoReoptimizeCurrentConversation();

  syncCollapseMemoryUi();
};

const initCollapseMemory = () => {
  if (collapseMemoryState.initialized) {
    return;
  }

  collapseMemoryState.initialized = true;
  hydrateCollapseMemory();
  pruneCollapseMemoryEntries();

  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!(target instanceof Element)) {
        return;
      }

      const optionsTrigger = target.closest("[data-conversation-options-trigger]");
      if (optionsTrigger instanceof Element) {
        const conversationKey = getConversationKeyFromOptionsTrigger(optionsTrigger);
        if (conversationKey) {
          collapseMemoryState.recentOptionsConversationKey = conversationKey;
          collapseMemoryState.recentOptionsAt = Date.now();
        }
        return;
      }

      if (!isArchiveActionElement(target)) {
        return;
      }

      const now = Date.now();
      const trackedConversationKey =
        collapseMemoryState.recentOptionsConversationKey &&
        now - collapseMemoryState.recentOptionsAt <= COLLAPSE_ARCHIVE_TRIGGER_WINDOW_MS
          ? collapseMemoryState.recentOptionsConversationKey
          : state.conversationKey || "";

      collapseMemoryState.recentOptionsConversationKey = "";
      collapseMemoryState.recentOptionsAt = 0;

      if (trackedConversationKey) {
        confirmArchivedConversationCleanup(trackedConversationKey);
      }
    },
    true,
  );

  void hydrateCollapseMemoryFromExtension();
};

const getVirtualCollapseTop = (fold = state.virtualCollapse) => {
  if (!fold) return 0;
  const firstKept = getTimelineSourceNodes(fold.transcript)
    .find(node => getVirtualizedUserKey(node) === fold.firstKey);
  const measured = firstKept && getTimelineItemViewportBounds(firstKept, getTimelineViewportMetrics(fold.root));
  if (measured) fold.top = measured.top;
  return Math.max(0, Math.min(fold.top, fold.root.scrollHeight - fold.root.clientHeight));
};

const clampVirtualCollapseScroll = () => {
  const fold = state.virtualCollapse;
  if (!fold || !fold.root.isConnected || fold.conversation !== getConversationKey()) return;
  if (fold.root.scrollTop >= fold.top + fold.root.clientHeight) return;
  const top = getVirtualCollapseTop(fold);
  if (fold.root.scrollTop < top - 1) fold.root.scrollTo({ top, behavior: "instant" });
};

const clearVirtualCollapse = () => {
  if (virtualCollapseScan) {
    const scan = virtualCollapseScan;
    scan.canceled = true;
    virtualCollapseScan = null;
    if (scan.root.isConnected && scan.conversation === getConversationKey()) {
      scan.root.scrollTo({ top: scan.originalTop, behavior: "instant" });
    }
  }
  state.virtualCollapse?.root.removeEventListener("scroll", clampVirtualCollapseScroll);
  state.virtualCollapse = null;
};

const resetFoldSearch = () => {
  clearTextHighlights();
  clearSearchHighlight();
  state.searchQuery = "";
  state.searchMatches = [];
  state.currentMatchIndex = -1;
  const input = document.getElementById("chatgpt-toolkit-search-input");
  if (input) input.value = "";
  updateSearchUI();
};

const collapseVirtualizedMessages = async (transcript, options) => {
  const { updateStatus } = options;
  if (virtualCollapseScan || historyScan) return false;
  if (state.virtualCollapse) {
    if (updateStatus) updateStatusByKey("status.collapseVisible", "info", { count: state.keepLatest });
    return false;
  }

  const root = resolveTimelineScrollRoot();
  if (!root || !transcript.isConnected) return false;
  const conversation = state.conversationKey;
  const scan = { root, transcript, conversation, originalTop: root.scrollTop, canceled: false };
  virtualCollapseScan = scan;
  if (updateStatus) updateStatusByKey("status.collapseScanning", "info");

  const found = new Map();
  let folded = false;
  const count = Math.max(1, state.keepLatest);
  const captureDeadline = Date.now() + 4200;
  try {
    const complete = await walkVirtualizedConversation(scan, entries => {
      recordTimelineEntries(entries, found);
      recordTimelineEntries(entries);
      return found.size > count && Date.now() > captureDeadline;
    });

    if (virtualCollapseScan !== scan || getConversationKey() !== conversation) return false;
    if (found.size <= count) {
      if (updateStatus) updateStatusByKey(complete ? "status.collapseNoNeed" : "status.collapseScanIncomplete");
      return false;
    }
    const recent = Array.from(found.values()).sort((a, b) => a.viewportTop - b.viewportTop).slice(-count);
    const first = recent[0];
    const kept = new Set(recent.map(item => item.key));
    const knownOlder = new Set(Array.from(timelineState.indexedUsers.values())
      .filter(entry => entry.viewportTop < first.viewportTop - 1 && !kept.has(entry.key))
      .map(entry => entry.key));
    state.virtualCollapse = { root, transcript, conversation, firstKey: first.key, top: first.viewportTop, knownOlder };
    state.isCollapsed = true;
    root.addEventListener("scroll", clampVirtualCollapseScroll, { passive: true });
    resetFoldSearch();
    if (updateStatus) updateStatusByKey("status.collapseVisible", "success", { count: recent.length });
    folded = true;
    return true;
  } finally {
    if (virtualCollapseScan === scan) {
      virtualCollapseScan = null;
      if (getConversationKey() === conversation && root.isConnected) {
        const topToRestore = folded ? Math.max(scan.originalTop, getVirtualCollapseTop()) : scan.originalTop;
        root.scrollTo({ top: topToRestore, behavior: "instant" });
        timelineState.rendered = false;
        renderTimeline();
        scheduleTimelineRefresh();
      }
    }
  }
};


const collapseOldMessages = (options = {}) => {
  const { rememberState = true, updateStatus = true } = options;

  ensureConversationState();
  const conversationKey = state.conversationKey;
  const transcript = getChatGPTTranscript();
  if (transcript) return collapseVirtualizedMessages(transcript, { rememberState, updateStatus });
  const nodes = getMessageNodes();
  if (nodes.length <= state.keepLatest) {
    if (updateStatus) {
      updateStatusByKey("status.collapseNoNeed", "info");
    }
    return false;
  }

  const toCollapse = nodes.slice(0, nodes.length - state.keepLatest);

  state.collapsedNodes.push(...toCollapse.map(node => ({ node })));
  toCollapse.forEach(node => node.classList.add("chatgpt-toolkit-folded-message"));
  resetFoldSearch();

  state.isCollapsed = true;
  if (rememberState && conversationKey) {
    rememberConversationCollapseState(conversationKey);
  }
  if (updateStatus) {
    updateStatusByKey("status.collapseDone", "success", { count: toCollapse.length });
  }
  renderTimeline();
  return true;
};

const restoreMessages = (options = {}) => {
  const { clearRemembered = true, updateStatus = true } = options;

  ensureConversationState();
  const conversationKey = state.conversationKey;
  const memoryCleared = clearRemembered && conversationKey
    ? clearConversationCollapseMemory(conversationKey)
    : false;

  if (virtualCollapseScan) {
    clearVirtualCollapse();
    if (updateStatus) updateStatusByKey("status.collapseCanceled", "info");
    renderTimeline();
    scheduleTimelineRefresh();
    return true;
  }

  if (!state.isCollapsed) {
    if (updateStatus) {
      updateStatusByKey(
        memoryCleared ? "status.restoreMemoryCleared" : "status.restoreNone",
        memoryCleared ? "success" : "info",
      );
    }
    return false;
  }

  if (state.virtualCollapse) {
    clearVirtualCollapse();
  } else {
    const root = resolveTimelineScrollRoot();
    const viewport = getTimelineViewportMetrics(root);
    const anchor = getMessageNodes().find(node => {
      const bounds = getTimelineItemViewportBounds(node, viewport);
      return bounds && bounds.bottom > viewport.top && bounds.top < viewport.bottom;
    });
    const originalTop = anchor?.getBoundingClientRect().top;
    state.collapsedNodes.forEach(({ node }) => node.classList.remove("chatgpt-toolkit-folded-message"));
    if (anchor && root) {
      const delta = anchor.getBoundingClientRect().top - originalTop;
      if (Math.abs(delta) > 1) root.scrollBy({ top: delta, behavior: "instant" });
    }
  }

  state.collapsedNodes = [];
  state.isCollapsed = false;
  clearCollapseMemoryReoptimizeTimer();
  if (updateStatus) {
    updateStatusByKey(
      memoryCleared ? "status.restoreDoneMemoryCleared" : "status.restoreDone",
      "success",
    );
  }
  renderTimeline();
  return true;
};
