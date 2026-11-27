/*
 * ChatGPT Conversation Toolkit - DOM utilities
 */
const CHATGPT_TRANSCRIPT_SELECTOR = "[data-rail-chat-transcript]";
const CHATGPT_USER_MESSAGE_SELECTOR = '[data-message-author-role="user"], [data-user-message-bubble]';
const getChatGPTTranscript = () => document.querySelector('main ' + CHATGPT_TRANSCRIPT_SELECTOR);

const getReadableMessageNodes = ({ includeFolded = false } = {}) => {
  const transcript = getChatGPTTranscript();
  if (!transcript) return getMessageNodes();
  const nodes = Array.from(transcript.querySelectorAll("[data-user-message-bubble], [data-response-body]"));
  if (includeFolded || !state.virtualCollapse) return nodes;
  const viewport = getTimelineViewportMetrics(state.virtualCollapse.root);
  return nodes.filter(node => {
    const bounds = getTimelineItemViewportBounds(node, viewport);
    return bounds && bounds.top >= state.virtualCollapse.top - 1;
  });
};

const getConversationKey = () => {
  const match = window.location.pathname.match(/\/c\/([^/]+)/);
  if (match) {
    return match[1];
  }

  const domConversationId =
    document
      .querySelector("[data-conversation-id]")
      ?.getAttribute("data-conversation-id") ||
    document
      .querySelector("[data-message-id][data-conversation-id]")
      ?.getAttribute("data-conversation-id");
  if (domConversationId) {
    return domConversationId;
  }

  return `${window.location.pathname}${window.location.search}`;
};

const resetConversationState = () => {
  clearVirtualCollapse();
  resetHistoryIndex();
  state.collapsedNodes.forEach(({ node }) => node.classList.remove("chatgpt-toolkit-folded-message"));
  state.isCollapsed = false;
  state.collapsedNodes = [];
  state.searchQuery = '';
  state.searchMatches = [];
  state.currentMatchIndex = -1;

  const dialog = document.getElementById(READING_DIALOG_ID);
  if (dialog?.open) dialog.close();
  const filter = document.getElementById("chatgpt-toolkit-search-role");
  if (filter) filter.value = "all";
  updateSearchUI();

  if (typeof timelineState !== "undefined" && timelineState) {
    document.getElementById(TIMELINE_ID)?.classList.add("is-empty");
    timelineState.items = [];
    timelineState.indexedUsers.clear();
    timelineState.sourceNodes = [];
    timelineState.sourceSignature = "";
    timelineState.totalUserCount = 0;
    timelineState.activeIndex = -1;
    timelineState.hoverIndex = -1;
    timelineState.signature = "";
    timelineState.contentHeight = 0;
    timelineState.rendered = false;
    timelineState.refreshPending = false;
  }
};

const ensureConversationState = () => {
  const nextKey = getConversationKey();
  const changed = state.conversationKey !== nextKey;
  if (changed) {
    state.conversationKey = nextKey;
    resetConversationState();
  }
  return changed;
};

const normalizeMessageNode = (node) =>
  node.closest('[data-testid^="conversation-turn-"]') ||
  node.closest("article") ||
  node;

const getNodeConversationId = (node) =>
  node?.getAttribute("data-conversation-id") ||
  node?.dataset?.conversationId ||
  node?.querySelector("[data-conversation-id]")?.getAttribute("data-conversation-id") ||
  null;

const getMessageNodes = () => {
  const main = document.querySelector("main");
  if (!main) {
    return [];
  }

  const candidates = [
    ...Array.from(main.querySelectorAll("[data-message-author-role]")),
    ...Array.from(main.querySelectorAll("article")),
  ];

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
  const seen = new Set();
  filteredByConversation.forEach((node) => {
    if (node.classList.contains("chatgpt-toolkit-folded-message")) return;
    const messageId = node.getAttribute("data-message-id");
    const testId = node.getAttribute("data-testid");
    const key = messageId || testId || node;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    uniqueNodes.push(node);
  });

  return uniqueNodes;
};

const detectRole = (node) => {
  if (node?.matches("[data-user-message-bubble]")) return "user";
  if (node?.matches("[data-response-body]")) return "assistant";

  const explicitRole =
    node?.getAttribute("data-message-author-role") || node?.dataset?.messageAuthorRole;
  if (explicitRole) {
    return explicitRole;
  }

  if (node?.querySelector('[data-message-author-role="assistant"]')) {
    return "assistant";
  }
  if (node?.querySelector('[data-message-author-role="user"]')) {
    return "user";
  }
  if (node?.querySelector('img[alt*="ChatGPT"], svg[aria-label*="ChatGPT"], svg[aria-label*="Assistant"]')) {
    return "assistant";
  }
  if (node?.querySelector('img[alt*="User"], svg[aria-label*="User"]')) {
    return "user";
  }
  return "unknown";
};

const extractMessageText = (node) => {
  if (!node) return "";
  const roleNodes = node.matches && node.matches("[data-message-author-role]") ? [node] : Array.from((node.querySelectorAll && node.querySelectorAll("[data-message-author-role]")) || []);
  if (roleNodes.length > 0) {
    return roleNodes.map(rn => (rn.textContent || "").trim()).filter(text => text.length > 0).join("\n\n");
  }
  return (node.textContent || "").trim();
};

const buildMessagePayload = (nodes) => {
  const seenIds = new Set();
  return nodes
    .map((node) => {
      const roleNode = node.matches("[data-message-author-role]")
        ? node
        : node.querySelector("[data-message-author-role]") || node;
      const messageId = roleNode?.getAttribute("data-message-id") || node.getAttribute("data-message-id");
      if (messageId && seenIds.has(messageId)) {
        return null;
      }
      if (messageId) {
        seenIds.add(messageId);
      }

      const role = detectRole(roleNode);
      const text = extractMessageText(node);

      if (!text) {
        return null;
      }

      return { role, text };
    })
    .filter(Boolean)
    .map((message, index) => ({
      index: index + 1,
      role: message.role,
      text: message.text,
    }));
};

const updateStatus = (message, tone = "info") => {
  const status = document.getElementById(STATUS_ID);
  if (!status) {
    return;
  }
  delete status.dataset.i18nKey;
  delete status.dataset.i18nParams;
  status.textContent = message;
  status.dataset.tone = tone;
};

const updateStatusByKey = (key, tone = "info", params = {}) => {
  const status = document.getElementById(STATUS_ID);
  if (!status) {
    return;
  }
  status.dataset.i18nKey = key;
  status.dataset.i18nParams = JSON.stringify(params);
  status.textContent = t(key, params);
  status.dataset.tone = tone;
};

const refreshStatusLocalization = () => {
  const status = document.getElementById(STATUS_ID);
  if (!status) {
    return;
  }

  const key = status.dataset.i18nKey;
  if (!key) {
    return;
  }

  let params = {};
  try {
    params = status.dataset.i18nParams ? JSON.parse(status.dataset.i18nParams) : {};
  } catch (error) {
    params = {};
  }

  status.textContent = t(key, params);
};

const createRafDragController = (applyPosition) => {
  let frameId = 0;
  let pendingPosition = null;

  const flush = () => {
    frameId = 0;
    if (!pendingPosition) {
      return;
    }
    const nextPosition = pendingPosition;
    pendingPosition = null;
    applyPosition(nextPosition);
  };

  return {
    schedule(position) {
      pendingPosition = position;
      if (frameId) {
        return;
      }
      frameId = requestAnimationFrame(flush);
    },
    flush() {
      if (!pendingPosition) {
        return;
      }
      if (frameId) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
      const nextPosition = pendingPosition;
      pendingPosition = null;
      applyPosition(nextPosition);
    },
    cancel() {
      if (frameId) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
      pendingPosition = null;
    },
  };
};

const applyDragTransform = (element, translateX, translateY, baseTransform = "") => {
  if (!(element instanceof HTMLElement)) {
    return;
  }
  const translate = `translate3d(${Math.round(translateX)}px, ${Math.round(translateY)}px, 0)`;
  element.style.transform =
    baseTransform && baseTransform !== "none"
      ? `${baseTransform} ${translate}`
      : translate;
};

const resetDragTransform = (element, baseTransform = "") => {
  if (!(element instanceof HTMLElement)) {
    return;
  }
  element.style.transform = baseTransform && baseTransform !== "none" ? baseTransform : "";
};
