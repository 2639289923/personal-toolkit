/*
 * ChatGPT Conversation Toolkit - Reading tools
 */
const READING_DIALOG_ID = "chatgpt-toolkit-reading-dialog";
const HEADING_SELECTOR = "h1,h2,h3,h4,h5,h6,[role=heading]";
const bookmarkStorageKey = (conversation) => "toolkit-bookmarks:" + conversation;

const messageRoleLabel = (role) =>
  t("export.role." + (role === "user" || role === "assistant" ? role : "unknown"));

const messagePreview = (node) => {
  const modern = node.matches("[data-user-message-bubble], [data-response-body]");
  const text = modern ? (node.innerText || node.textContent) : extractMessageText(node);
  return text.replace(/\s+/g, " ").trim();
};

const getReadingAnchor = (node, viewport = getTimelineViewportMetrics()) => {
  const unit = node.closest("[data-chatgpt-search-unit-key], [data-content-search-unit-key]");
  const unitKey = unit?.getAttribute("data-chatgpt-search-unit-key") ||
    unit?.getAttribute("data-content-search-unit-key");
  const messageId = node.getAttribute("data-message-id") ||
    node.querySelector("[data-message-id]")?.getAttribute("data-message-id");
  const key = unitKey || messageId;
  const bounds = viewport ? getTimelineItemViewportBounds(node, viewport) : null;
  return { key: key ? detectRole(node) + ":" + key : "", top: bounds?.center };
};

const resolveReadingAnchor = async (anchor, conversation) => {
  if (getConversationKey() !== conversation || !anchor.key) return null;
  const find = () => getReadableMessageNodes().find(node => getReadingAnchor(node, null).key === anchor.key);
  const current = find();
  if (current) return current;
  const root = resolveTimelineScrollRoot();
  if (!root || !Number.isFinite(anchor.top)) return null;
  root.scrollTo({ top: anchor.top - root.clientHeight / 2, behavior: "instant" });
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 80));
    if (getConversationKey() !== conversation) return null;
    const node = find();
    if (node) return node;
  }
  return null;
};

const jumpToReadingTarget = (node) => {
  node.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    block: "center",
  });
  highlightTimelineMessageNode(node);
};

const readingElement = (tag, text = "", className = "") => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};

const readingButton = (label, onClick, className = "") => {
  const button = readingElement("button", label, className);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
};

const readToolkitItems = async (key) => {
  const area = getExtensionStorageArea();
  if (!area) throw new Error("Extension storage unavailable");
  const result = await area.get(key);
  return Array.isArray(result[key]) ? result[key] : [];
};

const changeToolkitItems = async (key, change) => {
  const save = async () => {
    const next = change(await readToolkitItems(key));
    await getExtensionStorageArea().set({ [key]: next });
    return next;
  };
  return navigator.locks ? navigator.locks.request(key, save) : save();
};

const readBookmarks = (conversation) => readToolkitItems(bookmarkStorageKey(conversation));
const changeBookmarks = (conversation, change) => changeToolkitItems(bookmarkStorageKey(conversation), change);

const getReplyHeadings = (node) => {
  const body = node.querySelector('[data-message-author-role="assistant"]') || node;
  return Array.from(body.querySelectorAll(HEADING_SELECTOR + ", p, [data-d-text-flow]")).filter(element => {
    if (element.matches("[data-conversation-role]") || element.closest("pre, button, [hidden], [aria-hidden='true']")) return false;
    const text = element.textContent.replace(/\s+/g, " ").trim();
    if (!text) return false;
    if (element.matches(HEADING_SELECTOR)) return true;
    if (element.closest(HEADING_SELECTOR) || element.querySelector(HEADING_SELECTOR) || text.length > 90) return false;
    const bold = element.querySelector("strong, b");
    return Boolean(bold && bold.textContent.trim() === element.textContent.trim() &&
      !Array.from(element.children).some(child => child.matches("p, [data-d-text-flow]")));
  });
};

const openReadingTools = async (mode, selectedNodes = null) => {
  ensureConversationState();
  const conversation = state.conversationKey;
  const oldDialog = document.getElementById(READING_DIALOG_ID);
  if (oldDialog?.open) oldDialog.close();
  oldDialog?.remove();
  const dialog = readingElement("dialog", "", "chatgpt-toolkit-reading");
  dialog.id = READING_DIALOG_ID;
  dialog.setAttribute("aria-labelledby", READING_DIALOG_ID + "-title");
  const title = readingElement("h2", t("reading." + mode));
  title.id = READING_DIALOG_ID + "-title";
  const header = readingElement("header");
  header.append(title, readingButton(t("settings.close"), () => dialog.close()));
  const body = readingElement("div", "", "chatgpt-toolkit-reading-body");
  const status = readingElement("p", "", "chatgpt-toolkit-reading-status");
  status.setAttribute("role", "status");
  dialog.append(header, body, status);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  syncToolkitTheme();
  dialog.showModal();

  const messages = getReadableMessageNodes();
  const loadedOnly = Boolean(getChatGPTTranscript());
  const showError = () => { status.textContent = t("reading.storageError"); };
  const jump = async (node, anchor, heading) => {
    const headingText = typeof heading === "string" ? heading : heading?.textContent.trim();
    dialog.close();
    const message = node?.isConnected ? node : await resolveReadingAnchor(anchor, conversation);
    if (getConversationKey() !== conversation) return;
    let target = heading?.isConnected ? heading : message;
    if (headingText && message && !heading?.isConnected) {
      target = getReplyHeadings(message).find(element => element.textContent.trim() === headingText) || message;
    }
    if (target) jumpToReadingTarget(target);
    else updateStatusByKey("reading.jumpUnavailable");
  };

  if (mode === "offline") return renderOfflineExport({ conversation, dialog, body, status, selectedNodes });

  if (mode === "compare" || mode === "excerpts" || mode === "recap") {
    return renderConversationWorkbench({ mode, conversation, dialog, body, status, messages, jump });
  }

  if (mode === "outline") {
    const list = readingElement("ol", "", "chatgpt-toolkit-reading-list");
    const seen = new Set();
    messages.filter(node => detectRole(node) === "assistant").forEach(node => {
      let anchor;
      getReplyHeadings(node).forEach(heading => {
        if (seen.has(heading)) return;
        seen.add(heading);
        anchor ||= getReadingAnchor(node);
        const item = readingElement("li");
        item.append(readingButton(heading.textContent.replace(/\s+/g, " ").trim(), () => jump(node, anchor, heading)));
        list.append(item);
      });
    });
    body.append(list.children.length ? list : readingElement("p", t("reading.noHeadings")));
    if (loadedOnly) status.textContent = t("reading.loaded");
    return;
  }

  if (mode === "selectExport") {
    const nodes = [...state.collapsedNodes.map(({ node }) => node), ...messages];
    const choices = nodes.map(node => ({
      node, preview: messagePreview(node) || (listMessageImages(node).length ? t("reading.attachment") : ""),
    })).filter(choice => choice.preview);
    const list = readingElement("div", "", "chatgpt-toolkit-reading-list");
    const inputs = choices.map(({ node, preview }) => {
      const checkbox = readingElement("input");
      checkbox.type = "checkbox";
      const label = readingElement("label", "", "chatgpt-toolkit-reading-choice");
      label.append(checkbox, readingElement("strong", messageRoleLabel(detectRole(node))), readingElement("span", preview.slice(0, 165)));
      list.append(label);
      return checkbox;
    });
    const actions = readingElement("div", "", "chatgpt-toolkit-reading-actions");
    const download = readingButton(t("reading.download", { count: 0 }), () => {
      if (getConversationKey() !== conversation) return dialog.close();
      exportMessages("markdown", choices.filter((_, index) => inputs[index].checked).map(({ node }) => node));
      dialog.close();
    }, "is-primary");
    const offline = readingButton(t("reading.offline"), () => {
      if (getConversationKey() !== conversation) return dialog.close();
      void openReadingTools("offline", choices.filter((_, index) => inputs[index].checked).map(({ node }) => node));
    });
    const updateSelection = () => {
      const count = inputs.filter(input => input.checked).length;
      download.disabled = offline.disabled = count === 0;
      download.textContent = t("reading.download", { count });
    };
    const toggleAll = (checked) => {
      inputs.forEach(input => { input.checked = checked; });
      updateSelection();
    };
    const selectAll = readingButton(t("reading.selectAll"), () => toggleAll(true));
    const clear = readingButton(t("reading.clearSelection"), () => toggleAll(false));
    selectAll.disabled = clear.disabled = !inputs.length;
    actions.append(selectAll, clear, offline, download);
    list.addEventListener("change", updateSelection);
    updateSelection();
    body.append(choices.length ? list : readingElement("p", t("status.exportEmpty")), actions);
    if (loadedOnly) status.textContent = t("reading.loaded");
    return;
  }

  if (!/\/c\/[^/]+/.test(window.location.pathname) && !document.querySelector("[data-conversation-id]")) {
    body.append(readingElement("p", t("reading.needsConversation")));
    return;
  }
  const viewport = getTimelineViewportMetrics();
  const mounted = new Map();
  for (const node of messages) {
    const anchor = getReadingAnchor(node, viewport);
    if (anchor.key) mounted.set(anchor.key, { ...anchor, node, role: detectRole(node), preview: messagePreview(node).slice(0, 115) });
  }
  status.textContent = t("reading.loading");
  let saved;
  try {
    saved = await readBookmarks(conversation);
  } catch (error) {
    showError();
    return;
  }

  const renderBookmarks = () => {
    body.replaceChildren();
    const entries = new Map(saved.map(item => [item.key, item]));
    mounted.forEach((item, key) => entries.set(key, item));
    status.textContent = "";
    if (!entries.size) {
      body.append(readingElement("p", t("reading.noMessages")));
      return;
    }

    const form = readingElement("form", "", "chatgpt-toolkit-bookmark-form");
    const select = readingElement("select");
    const note = readingElement("input");
    note.type = "text";
    note.maxLength = 280;
    note.placeholder = t("reading.notePlaceholder");
    note.setAttribute("aria-label", t("reading.notePlaceholder"));
    select.setAttribute("aria-label", t("reading.chooseMessage"));
    const placeholder = readingElement("option", t("reading.chooseMessage"));
    placeholder.value = "";
    select.append(placeholder);
    for (const item of entries.values()) {
      const option = readingElement("option", messageRoleLabel(item.role) + " · " + (item.preview || t("reading.attachment")));
      option.value = item.key;
      select.append(option);
    }
    const save = readingElement("button", t("reading.saveBookmark"), "is-primary");
    save.type = "submit";
    save.disabled = true;
    const loadNote = () => {
      note.value = saved.find(item => item.key === select.value)?.note || "";
      save.disabled = !select.value;
    };
    select.addEventListener("change", loadNote);
    form.append(select, note, save);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const item = entries.get(select.value);
      if (!item || getConversationKey() !== conversation) return;
      const bookmark = { key: item.key, top: item.top ?? null, role: item.role, preview: item.preview, note: note.value.trim() };
      save.disabled = true;
      try {
        saved = await changeBookmarks(conversation, items => [bookmark, ...items.filter(old => old.key !== bookmark.key)]);
        renderBookmarks();
        status.textContent = t("reading.bookmarkSaved");
      } catch (error) {
        showError();
      } finally {
        save.disabled = false;
      }
    });

    const list = readingElement("ul", "", "chatgpt-toolkit-reading-list");
    saved.forEach(item => {
      const row = readingElement("li", "", "chatgpt-toolkit-bookmark-row");
      const open = readingButton(messageRoleLabel(item.role) + " · " + (item.preview || t("reading.attachment")),
        () => jump(mounted.get(item.key)?.node, item));
      const edit = readingButton(t("reading.editNote"), () => {
        select.value = item.key;
        loadNote();
        note.focus();
      });
      const remove = readingButton(t("reading.removeBookmark"), async () => {
        remove.disabled = true;
        try {
          saved = await changeBookmarks(conversation, items => items.filter(old => old.key !== item.key));
          renderBookmarks();
        } catch (error) {
          remove.disabled = false;
          showError();
        }
      });
      const actions = readingElement("div", "", "chatgpt-toolkit-reading-actions");
      actions.append(edit, remove);
      row.append(open);
      if (item.note) row.append(readingElement("p", item.note));
      row.append(actions);
      list.append(row);
    });
    body.append(form, saved.length ? list : readingElement("p", t("reading.noBookmarks")));
  };

  if (dialog.open && getConversationKey() === conversation) renderBookmarks();
};

