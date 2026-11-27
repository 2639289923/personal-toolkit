/*
 * ChatGPT Conversation Toolkit - Search
 */
// ============ 搜索功能 ============

let displayedSearchMatches = null;
let displayedSearchLanguage = "";

const updateSearchUI = () => {
  const searchResult = document.getElementById('chatgpt-toolkit-search-result');
  const prevBtn = document.getElementById('chatgpt-toolkit-search-prev');
  const nextBtn = document.getElementById('chatgpt-toolkit-search-next');

  if (!searchResult || !prevBtn || !nextBtn) return;

  searchResult.parentElement.hidden = !state.searchQuery;
  const list = document.getElementById("chatgpt-toolkit-search-results");
  if (list) {
    list.parentElement.hidden = !state.searchQuery;
    list.setAttribute("aria-label", t("search.results"));
    const language = messageRoleLabel("assistant");
    if (displayedSearchMatches !== state.searchMatches || displayedSearchLanguage !== language || !list.childElementCount) {
      list.replaceChildren(...state.searchMatches.map((match, index) => {
        const item = readingElement("li");
        const button = readingButton("", () => void selectSearchMatch(index));
        button.append(readingElement("small", messageRoleLabel(match.role)),
          document.createTextNode(match.before),
          readingElement("mark", match.matched),
          document.createTextNode(match.after));
        item.append(button);
        return item;
      }));
      displayedSearchMatches = state.searchMatches;
      displayedSearchLanguage = language;
    }
    Array.from(list.children).forEach((item, index) => {
      if (index === state.currentMatchIndex) item.firstElementChild.setAttribute("aria-current", "true");
      else item.firstElementChild.removeAttribute("aria-current");
    });
  }
  if (state.searchMatches.length === 0) {
    if (state.searchQuery) {
      searchResult.textContent = t("search.noMatch");
    } else {
      searchResult.textContent = '';
    }
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  } else {
    searchResult.textContent = `${state.currentMatchIndex + 1} / ${state.searchMatches.length}`;
    prevBtn.disabled = state.searchMatches.length <= 1;
    nextBtn.disabled = state.searchMatches.length <= 1;
  }
};

const clearTextHighlights = () => window.CSS?.highlights?.delete("chatgpt-toolkit-search");

const findSearchTextRange = (message, query) => {
  const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const offset = node.textContent.toLowerCase().indexOf(query);
    if (offset < 0 || node.parentElement.closest("button, [hidden], [aria-hidden='true']")) continue;
    const range = document.createRange();
    range.setStart(node, offset);
    range.setEnd(node, offset + query.length);
    return range;
  }
  return null;
};

const clearSearchHighlight = () => {
  document.querySelectorAll('.chatgpt-toolkit-search-highlight').forEach(el => {
    el.classList.remove('chatgpt-toolkit-search-highlight');
  });
};

const performSearch = (query, { jump = true } = {}) => {
  ensureConversationState();
  state.searchQuery = query.replace(/\s+/g, " ").trim().toLowerCase();
  state.searchMatches = [];
  state.currentMatchIndex = -1;

  // 先清除上一次的所有高亮
  clearTextHighlights();
  clearSearchHighlight();

  // 检查是否处于隐藏状态
  if (state.isCollapsed && !state.virtualCollapse) {
    updateStatusByKey("status.searchRestoreFirst", "info");
    updateSearchUI();
    return;
  }

  if (!state.searchQuery) {
    const status = document.getElementById(STATUS_ID);
    if (["status.searchLoaded", "status.searchIndexed"].includes(status?.dataset.i18nKey)) {
      updateStatus("");
    }
    updateSearchUI();
    return;
  }

  const transcript = getChatGPTTranscript();
  if (transcript) {
    updateStatusByKey(historyMessages.size ? "status.searchIndexed" : "status.searchLoaded", "info");
  }
  const filter = document.getElementById("chatgpt-toolkit-search-role")?.value || "all";
  const viewport = getTimelineViewportMetrics();
  mergeConversationHistory(getReadableMessageNodes()).forEach(entry => {
    const { node, role } = entry;
    if (filter !== "all" && role !== filter) return;
    const text = entry.text ? entry.text.replace(/\s+/g, " ") : messagePreview(node);
    const position = text.toLowerCase().indexOf(state.searchQuery);
    if (position < 0) return;
    const end = position + state.searchQuery.length;
    const start = Math.max(position - 33, 0);
    const stop = Math.min(end + 63, text.length);
    state.searchMatches.push({
      node,
      role,
      anchor: node ? getReadingAnchor(node, viewport) : entry.anchor,
      before: (start ? "…" : "") + text.slice(start, position),
      matched: text.slice(position, end),
      after: text.slice(end, stop) + (stop < text.length ? "…" : ""),
    });
  });

  if (state.searchMatches.length) {
    state.currentMatchIndex = 0;
    if (jump) void selectSearchMatch(0);
    else updateSearchUI();
  } else {
    updateSearchUI();
  }
};

const selectSearchMatch = async (index) => {
  ensureConversationState();
  if (state.isCollapsed && !state.virtualCollapse) {
    updateStatusByKey("status.searchRestoreFirst", "info");
    return;
  }
  const match = state.searchMatches[index];
  if (!match) return;
  const conversation = state.conversationKey;
  state.currentMatchIndex = index;
  updateSearchUI();
  const node = match.node?.isConnected ? match.node : await resolveReadingAnchor(match.anchor, conversation);
  if (getConversationKey() !== conversation || state.searchMatches[state.currentMatchIndex] !== match) return;
  if (!node) {
    updateStatusByKey("reading.jumpUnavailable");
    return;
  }
  match.node = node;
  clearSearchHighlight();
  clearTextHighlights();
  node.classList.add('chatgpt-toolkit-search-highlight');
  const range = findSearchTextRange(node, state.searchQuery);
  if (range && window.CSS?.highlights && typeof Highlight === "function") {
    CSS.highlights.set("chatgpt-toolkit-search", new Highlight(range));
  }
  const target = range?.startContainer.parentElement || node;
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
  target.scrollIntoView({ behavior, block: "center" });
};

const navigateSearchMatch = (step) => {
  const count = state.searchMatches.length;
  if (count) void selectSearchMatch((state.currentMatchIndex + step + count) % count);
};

const navigateToPrevMatch = () => navigateSearchMatch(-1);
const navigateToNextMatch = () => navigateSearchMatch(1);

// ============ 时间线功能 ============
