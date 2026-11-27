/*
 * ChatGPT Conversation Toolkit - drafting, excerpts, and reading progress
 *
 * Opt-in local archiving and bounded history traversal were informed by
 * https://github.com/bujue3709/GPT-Conversation-Toolkit/commit/bca00ba
 * and https://github.com/thekester/chatgpt-export.
 */
const TEXT_ACTIONS_ID = "chatgpt-toolkit-text-actions";
const EXCERPT_STORAGE_KEY = "toolkit-excerpts";
const comparison = { conversation: "", first: null, second: null };

const buildReplyDiff = (before, after) => {
  const a = before.split(/\n\s*\n/).filter(Boolean);
  const b = after.split(/\n\s*\n/).filter(Boolean);
  const rows = [];
  let left = 0;
  let right = 0;
  while (left < a.length && right < b.length && a[left] === b[right]) {
    rows.push({ first: a[left++], second: b[right++], changed: false });
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > left && endB > right && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const n = endA - left;
  const m = endB - right;
  const stride = m + 1;
  const matrix = n * m > 500000 ? null : new Uint32Array((n + 1) * stride);
  if (matrix) {
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        matrix[i * stride + j] = a[left + i] === b[right + j]
          ? 1 + matrix[(i + 1) * stride + j + 1]
          : Math.max(matrix[(i + 1) * stride + j], matrix[i * stride + j + 1]);
      }
    }
  }

  let removed = [];
  let added = [];
  const flush = () => {
    for (let index = 0; index < Math.max(removed.length, added.length); index += 1) {
      rows.push({ first: removed[index] || "", second: added[index] || "", changed: true });
    }
    removed = [];
    added = [];
  };

  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[left + i] === b[right + j]) {
      flush();
      rows.push({ first: a[left + i], second: b[right + j], changed: false });
      i += 1;
      j += 1;
    } else if (i < n && (j >= m || !matrix || matrix[(i + 1) * stride + j] >= matrix[i * stride + j + 1])) {
      removed.push(a[left + i++]);
    } else {
      added.push(b[right + j++]);
    }
  }
  flush();
  for (; endA < a.length; endA += 1, endB += 1) rows.push({ first: a[endA], second: b[endB], changed: false });
  return rows;
};

const renderReplyComparison = ({ conversation, body, status, messages }) => {
  if (comparison.conversation !== conversation) Object.assign(comparison, { conversation, first: null, second: null });
  const replies = new Map();
  mergeConversationHistory(messages).filter(entry => entry.role === "assistant").forEach((entry, index) => {
    const text = entry.markdown ?? renderMarkdownMessage(entry.node).trim();
    if (!text) return;
    const key = entry.anchor.key || "reply:" + index + ":" + text.slice(0, 64);
    const preview = entry.text ? entry.text.replace(/\s+/g, " ") : messagePreview(entry.node);
    replies.set(key, { key, text, preview: preview.slice(0, 100) });
  });
  [comparison.first, comparison.second].filter(Boolean).forEach(item => {
    if (!replies.has(item.key)) replies.set(item.key, item);
  });
  const values = [...replies.values()];
  if (!comparison.first && !comparison.second && values.length >= 2) {
    comparison.first = values[0];
    comparison.second = values.at(-1);
  }

  const controls = readingElement("div", "", "chatgpt-toolkit-compare-controls");
  const output = readingElement("div", "", "chatgpt-toolkit-diff");
  const render = () => {
    output.replaceChildren();
    if (!comparison.first || !comparison.second) return;
    const rows = buildReplyDiff(comparison.first.text, comparison.second.text);
    status.textContent = rows.some(row => row.changed) ? "" : t("reading.diffSame");
    for (const row of rows) {
      const group = readingElement("div", "", "chatgpt-toolkit-diff-row");
      ["first", "second"].forEach(side => {
        const cell = readingElement("div", "", row.changed && row[side] ? "is-" + side : "");
        if (row[side]) {
          cell.append(readingElement("p", row[side]));
          if (row.changed) {
            cell.append(readingButton(t("reading.copyExcerpt"), async () => {
              try {
                await navigator.clipboard.writeText(row[side]);
                status.textContent = t("reading.copied");
              } catch {
                status.textContent = t("reading.copyFailed");
              }
            }));
          }
        }
        group.append(cell);
      });
      output.append(group);
    }
  };
  for (const [side, label] of [["first", "beforeVersion"], ["second", "afterVersion"]]) {
    const field = readingElement("label", t("reading." + label));
    const select = readingElement("select");
    const option = readingElement("option", t("reading.chooseReply"));
    option.value = "";
    select.append(option);
    for (const reply of values) {
      const item = readingElement("option", reply.preview);
      item.value = reply.key;
      select.append(item);
    }
    select.value = comparison[side]?.key || "";
    select.addEventListener("change", () => {
      comparison[side] = replies.get(select.value) || null;
      status.textContent = "";
      render();
    });
    field.append(select);
    controls.append(field);
  }
  body.append(readingElement("p", t("reading.compareHelp"), "chatgpt-toolkit-reading-help"), controls, output);
  render();
};

const renderExcerptBasket = async ({ body, status, dialog }) => {
  let excerpts;
  const update = async (change) => {
    try {
      excerpts = await changeToolkitItems(EXCERPT_STORAGE_KEY, change);
      if (dialog.open) render();
    } catch {
      status.textContent = t("reading.storageFailed");
    }
  };
  const render = () => {
    body.replaceChildren();
    status.textContent = "";
    if (!excerpts.length) {
      body.append(readingElement("p", t("reading.excerptsEmpty")));
      return;
    }

    const list = readingElement("ol", "", "chatgpt-toolkit-reading-list");
    excerpts.forEach((excerpt, index) => {
      const row = readingElement("li", "", "chatgpt-toolkit-excerpt");
      row.append(readingElement("p", excerpt.text));
      if (/^https:\/\/(?:chatgpt\.com|chat\.openai\.com)\//.test(excerpt.url)) {
        const source = readingElement("a", excerpt.title || t("reading.source"));
        source.href = excerpt.url;
        source.target = "_blank";
        source.rel = "noopener noreferrer";
        row.append(source);
      }
      const move = (change) => void update(items => {
        const from = items.findIndex(item => item.id === excerpt.id);
        const to = from + change;
        if (from >= 0 && to >= 0 && to < items.length) [items[from], items[to]] = [items[to], items[from]];
        return items;
      });
      const actions = readingElement("div", "", "chatgpt-toolkit-reading-actions");
      const up = readingButton(t("reading.excerptUp"), () => move(-1));
      const down = readingButton(t("reading.excerptDown"), () => move(1));
      up.disabled = index === 0;
      down.disabled = index === excerpts.length - 1;
      actions.append(up, down, readingButton(t("reading.removeExcerpt"),
        () => void update(items => items.filter(item => item.id !== excerpt.id))));
      row.append(actions);
      list.append(row);
    });
    const download = readingButton(t("reading.exportExcerpts"), () => {
      const text = "# " + t("reading.excerpts") + "\n\n" + excerpts.map(excerpt =>
        excerpt.text.split(/\r?\n/).map(line => "> " + line).join("\n") +
        (excerpt.url ? "\n\n" + t("reading.source") + " · " + excerpt.title + "\n" + excerpt.url : "")
      ).join("\n\n---\n\n");
      downloadToolkitFile(text, "md", "chatgpt-excerpts");
    }, "is-primary");
    body.append(list, download);
  };
  try {
    excerpts = await readToolkitItems(EXCERPT_STORAGE_KEY);
    if (dialog.open) render();
  } catch {
    status.textContent = t("reading.storageFailed");
  }
};

const renderConversationRecap = async ({ conversation, body, status, dialog, messages, jump }) => {
  const headings = readingElement("ol", "", "chatgpt-toolkit-reading-list");
  const viewport = getTimelineViewportMetrics();
  for (const entry of mergeConversationHistory(messages).filter(item => item.role === "assistant")) {
    const { node } = entry;
    const anchor = node ? getReadingAnchor(node, viewport) : entry.anchor;
    for (const heading of (node ? getReplyHeadings(node) : entry.headings || [])) {
      const item = readingElement("li");
      const text = typeof heading === "string" ? heading : heading.textContent.trim();
      item.append(readingButton(text, () => jump(node, anchor, heading)));
      headings.append(item);
    }
  }

  let bookmarks = [];
  try {
    bookmarks = await readBookmarks(conversation);
  } catch {
    status.textContent = t("reading.storageFailed");
  }
  if (!dialog.open || conversation !== getConversationKey()) return;
  if (!bookmarks.length && !headings.children.length) {
    body.append(readingElement("p", t("reading.recapEmpty")));
    return;
  }

  if (bookmarks.length) {
    const list = readingElement("ul", "", "chatgpt-toolkit-reading-list");
    const mounted = new Map(messages.map(node => [getReadingAnchor(node, null).key, node]));
    for (const bookmark of bookmarks) {
      const row = readingElement("li", "", "chatgpt-toolkit-bookmark-row");
      row.append(readingButton(messageRoleLabel(bookmark.role) + " · " + (bookmark.preview || t("reading.attachment")),
        () => jump(mounted.get(bookmark.key), bookmark)));
      if (bookmark.note) row.append(readingElement("p", bookmark.note));
      list.append(row);
    }
    body.append(readingElement("h3", t("reading.bookmarks")), list);
  }
  if (headings.children.length) body.append(readingElement("h3", t("reading.outline")), headings);
  if (!status.textContent && getChatGPTTranscript()) {
    status.textContent = t(historyMessages.size ? "status.searchIndexed" : "reading.loaded");
  }
};

const renderConversationWorkbench = (options) => {
  if (options.mode === "compare") return renderReplyComparison(options);
  if (options.mode === "excerpts") return renderExcerptBasket(options);
  return renderConversationRecap(options);
};

const getMessageSelection = () => {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
  const range = selection.getRangeAt(0);
  const ancestor = range.commonAncestorContainer;
  const element = ancestor instanceof Element ? ancestor : ancestor.parentElement;
  const message = element?.closest("[data-response-body], [data-user-message-bubble], [data-message-author-role]");
  if (!message?.closest("main") || message.classList.contains("chatgpt-toolkit-folded-message")) return null;
  const text = selection.toString().trim();
  return text ? { text, rect: range.getBoundingClientRect() } : null;
};

const insertSelectionQuote = (text) => {
  const composer = document.querySelector("#prompt-textarea, main form [contenteditable=true], main form textarea");
  if (!composer || composer.matches(":disabled,[aria-disabled=true]") || !composer.isContentEditable && !(composer instanceof HTMLTextAreaElement)) {
    updateStatusByKey("reading.noComposer");
    return false;
  }
  const hasDraft = (composer.value || composer.textContent || "").trim();
  const quote = (hasDraft ? "\n\n" : "") + text.split(/\r?\n/).map(line => "> " + line).join("\n") + "\n\n";
  composer.focus({ preventScroll: true });
  if (composer instanceof HTMLTextAreaElement) {
    composer.setSelectionRange(composer.value.length, composer.value.length);
  } else {
    const range = document.createRange();
    range.selectNodeContents(composer);
    range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  if (!document.execCommand("insertText", false, quote)) {
    updateStatusByKey("reading.noComposer");
    return false;
  }
  updateStatusByKey("reading.quoteInserted", "success");
  return true;
};

const initSelectionActions = () => {
  const bar = readingElement("div", "", "chatgpt-toolkit-text-actions");
  bar.id = TEXT_ACTIONS_ID;
  bar.hidden = true;
  let captured = null;
  let frame = 0;
  const stash = readingButton("", async () => {
    if (!captured) return;
    const item = {
      id: crypto.randomUUID(),
      text: captured.text,
      title: document.title,
      url: /^https:\/\/(?:chatgpt\.com|chat\.openai\.com)\//.test(location.href) ? location.origin + location.pathname : "",
    };
    bar.hidden = true;
    try {
      await changeToolkitItems(EXCERPT_STORAGE_KEY, current => [...current, item]);
      updateStatusByKey("reading.excerptSaved", "success");
    } catch {
      updateStatusByKey("reading.storageFailed");
    }
  });
  const ask = readingButton("", () => {
    if (captured) insertSelectionQuote(captured.text);
    bar.hidden = true;
  });
  bar.append(stash, ask);
  bar.addEventListener("pointerdown", event => event.preventDefault());
  document.body.append(bar);
  syncToolkitTheme();

  const update = () => {
    frame = 0;
    captured = getMessageSelection();
    bar.hidden = !captured || Boolean(document.getElementById(READING_DIALOG_ID)?.open);
    if (bar.hidden) return;
    stash.textContent = t("reading.saveExcerpt");
    ask.textContent = t("reading.askSelection");
    const { rect } = captured;
    if (rect.bottom < 0 || rect.top >= innerHeight) {
      bar.hidden = true;
      return;
    }
    const left = Math.max(6, Math.min(rect.left, innerWidth - bar.offsetWidth - 6));
    const preferred = rect.top - bar.offsetHeight - 8;
    const top = Math.max(6, Math.min(preferred >= 6 ? preferred : rect.bottom + 8, innerHeight - bar.offsetHeight - 6));
    Object.assign(bar.style, { left: left + "px", top: top + "px" });
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  document.addEventListener("selectionchange", schedule);
  document.addEventListener("pointerup", schedule);
  window.addEventListener("scroll", schedule, { capture: true, passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") bar.hidden = true;
  });
};

const readingPositionKey = (conversation) => "toolkit-reading-position:" + conversation;

const resumeConversationReading = async () => {
  ensureConversationState();
  const conversation = state.conversationKey;
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(readingPositionKey(conversation)) || "null");
  } catch {
    saved = null;
  }
  const root = resolveTimelineScrollRoot();
  if (!root || !Number.isFinite(saved?.top)) {
    updateStatusByKey("reading.noResume");
    return;
  }
  if (state.virtualCollapse && saved.top < getVirtualCollapseTop()) {
    updateStatusByKey("status.searchRestoreFirst");
    return;
  }
  const node = saved.anchor?.key ? await resolveReadingAnchor(saved.anchor, conversation) : null;
  if (getConversationKey() !== conversation || !root.isConnected) return;
  const viewport = getTimelineViewportMetrics(root);
  const bounds = node && getTimelineItemViewportBounds(node, viewport);
  const top = bounds && Number.isFinite(saved.offset) ? bounds.top - saved.offset : saved.top;
  root.scrollTo({ top, behavior: "instant" });
  updateStatusByKey("reading.resumed", "success");
};

const initReadingProgress = () => {
  let intentUntil = 0;
  let timer = 0;
  let pending = null;
  const flush = () => {
    if (!pending) return;
    const { key, position } = pending;
    pending = null;
    try {
      localStorage.setItem(readingPositionKey(key), JSON.stringify(position));
    } catch {
      // Reading progress is optional if local storage is disabled.
    }
  };
  const mark = (event) => {
    if (event.target instanceof Element && (event.target.closest("main") || event.target === document.body)) {
      intentUntil = Date.now() + 1800;
    }
  };
  ["wheel", "touchmove", "pointerdown"].forEach(type => document.addEventListener(type, mark, { passive: true, capture: true }));
  document.addEventListener("keydown", event => {
    if (["ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown", " "].includes(event.key) &&
        !event.target.closest?.("input,textarea,[contenteditable=true]")) mark(event);
  }, true);

  window.addEventListener("scroll", event => {
    if (Date.now() > intentUntil || virtualCollapseScan || historyScan || document.hidden) return;
    const root = resolveTimelineScrollRoot();
    if (!root || event.target !== root && !(event.target === document && isDocumentLikeScrollRoot(root))) return;
    const key = getConversationKey();
    if (!/\/c\/[^/]+/.test(location.pathname) && !document.querySelector("[data-conversation-id]")) return;
    if (pending && pending.key !== key) flush();
    clearTimeout(timer);
    pending = { key, position: { top: root.scrollTop } };
    timer = setTimeout(() => {
      if (pending?.key === getConversationKey() && root.isConnected && !virtualCollapseScan && !historyScan) {
        const viewport = getTimelineViewportMetrics(root);
        for (const node of getReadableMessageNodes()) {
          const bounds = getTimelineItemViewportBounds(node, viewport);
          if (!bounds || bounds.bottom <= viewport.top || bounds.top >= viewport.bottom) continue;
          const anchor = getReadingAnchor(node, viewport);
          if (anchor.key) Object.assign(pending.position, { anchor, offset: bounds.top - viewport.top });
          break;
        }
      }
      flush();
    }, 260);
  }, { passive: true, capture: true });
  window.addEventListener("pagehide", flush);
};

const initConversationWorkbench = () => {
  initSelectionActions();
  initReadingProgress();
};

