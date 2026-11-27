/*
 * ChatGPT Conversation Toolkit - Toolbar and drag behavior
 */
const TOOLKIT_REPO_URL = "https://github.com/bujue3709/chatgpt-Long-conversation-optimization";
const TOOLKIT_FEEDBACK_URL = `${TOOLKIT_REPO_URL}/issues/new`;

const TOOLKIT_LAUNCHER_MARGIN = 8;

const setFloatingButtonPosition = (button, left, top, persist = false) => {
  button.style.transform = "";
  button.style.left = Math.round(left) + "px";
  button.style.top = Math.round(top) + "px";
  button.style.right = "auto";
  button.style.bottom = "auto";
  if (persist) saveMinimizedPosition({ left: Math.round(left), top: Math.round(top), free: true });
};

const ensureButtonVisible = (button) => {
  const rect = button.getBoundingClientRect();
  const position = clampFloatingButtonPosition(rect.left, rect.top, rect.width, rect.height);
  if (position.left !== rect.left || position.top !== rect.top) {
    setFloatingButtonPosition(button, position.left, position.top);
  }
};

const getToolbarLanguageOptionsMarkup = () => {
  const selectedPreference = getLanguagePreference();
  const options = [
    {
      value: TOOLKIT_LANGUAGE_AUTO,
      label: getLanguageMenuLabel(TOOLKIT_LANGUAGE_AUTO),
    },
    {
      value: "en",
      label: t("language.english"),
    },
    {
      value: "zh-CN",
      label: t("language.chinese"),
    },
  ];

  return options
    .map(
      (option) =>
        `<option value="${option.value}"${option.value === selectedPreference ? " selected" : ""}>${option.label}</option>`,
    )
    .join("");
};

const refreshMinimizedButtonLocalization = () => {
  const button = document.getElementById(MINIMIZED_ID);
  if (!(button instanceof HTMLButtonElement)) {
    return;
  }
  button.title = t("toolbar.expandAria");
  button.setAttribute("aria-label", button.title);
};

const refreshCollapseMemoryIndicator = () => {
  const toolbar = document.getElementById(TOOLKIT_ID);
  if (!(toolbar instanceof HTMLElement)) {
    return;
  }

  const indicator = toolbar.querySelector(".chatgpt-toolkit-memory-indicator");
  if (!(indicator instanceof HTMLElement)) {
    return;
  }

  const remembered = Boolean(
    state.conversationKey && !getChatGPTTranscript() && typeof isConversationCollapseRemembered === "function"
      ? isConversationCollapseRemembered(state.conversationKey)
      : false,
  );

  indicator.textContent = t("toolbar.collapseMemoryBadge");
  indicator.title = t("toolbar.collapseMemoryHint");
  indicator.setAttribute("aria-label", t("toolbar.collapseMemoryHint"));
  indicator.toggleAttribute("hidden", !remembered);
  indicator.dataset.active = remembered ? "1" : "0";
};

const refreshToolbarLocalization = () => {
  const toolbar = document.getElementById(TOOLKIT_ID);
  if (!(toolbar instanceof HTMLElement)) {
    refreshMinimizedButtonLocalization();
    return;
  }

  toolbar.querySelectorAll("[data-toolkit-label]").forEach((element) => {
    element.textContent = t(element.dataset.toolkitLabel);
  });
  toolbar.querySelector('[data-action="minimize"]').setAttribute("aria-label", t("toolbar.minimizeAria"));

  refreshCollapseMemoryIndicator();

  const languageLabel = toolbar.querySelector(".chatgpt-toolkit-language-label");
  if (languageLabel instanceof HTMLElement) {
    languageLabel.textContent = t("language.label");
  }

  const languageSelect = toolbar.querySelector("#chatgpt-toolkit-language-select");
  if (languageSelect instanceof HTMLSelectElement) {
    languageSelect.innerHTML = getToolbarLanguageOptionsMarkup();
    languageSelect.value = getLanguagePreference();
    languageSelect.setAttribute("aria-label", t("language.label"));
  }

  const roleFilter = toolbar.querySelector("#chatgpt-toolkit-search-role");
  if (roleFilter) {
    roleFilter.setAttribute("aria-label", t("search.roleFilter"));
    roleFilter.options[0].textContent = t("search.allRoles");
    roleFilter.options[1].textContent = messageRoleLabel("user");
    roleFilter.options[2].textContent = messageRoleLabel("assistant");
  }

  const searchInput = toolbar.querySelector("#chatgpt-toolkit-search-input");
  if (searchInput instanceof HTMLInputElement) {
    searchInput.placeholder = t("toolbar.searchPlaceholder");
    searchInput.setAttribute("aria-label", t("toolbar.searchPlaceholder"));
  }

  const searchButton = toolbar.querySelector('[data-action="search"]');
  if (searchButton instanceof HTMLButtonElement) {
    searchButton.textContent = t("toolbar.search");
    searchButton.title = t("toolbar.searchTitle");
  }

  const prevButton = toolbar.querySelector('[data-action="search-prev"]');
  if (prevButton instanceof HTMLButtonElement) {
    prevButton.textContent = t("toolbar.searchPrev");
    prevButton.title = t("toolbar.searchPrevTitle");
  }

  const nextButton = toolbar.querySelector('[data-action="search-next"]');
  if (nextButton instanceof HTMLButtonElement) {
    nextButton.textContent = t("toolbar.searchNext");
    nextButton.title = t("toolbar.searchNextTitle");
  }

  refreshStatusLocalization();
  refreshMinimizedButtonLocalization();
  updateSearchUI();
  updateTimelineToggleButton();
};

const buildToolbar = () => {
  const container = document.createElement("section");
  container.id = TOOLKIT_ID;
  container.setAttribute("aria-labelledby", "chatgpt-toolkit-title");
  const button = (action, key, style = "") =>
    `<button type="button" class="chatgpt-toolkit-button ${style}" data-action="${action}" data-toolkit-label="${key}">${t(key)}</button>`;

  container.innerHTML = `
    <div class="chatgpt-toolkit-header">
      <strong id="chatgpt-toolkit-title" data-toolkit-label="toolbar.title">${t("toolbar.title")}</strong>
      <button type="button" class="chatgpt-toolkit-minimize" data-action="minimize" data-toolkit-label="toolbar.minimize" aria-label="${t("toolbar.minimizeAria")}">${t("toolbar.minimize")}</button>
    </div>
    <div class="chatgpt-toolkit-panel-body">
      <div class="chatgpt-toolkit-actions">
        ${button("jump-top", "toolbar.jumpTop")}
        ${button("jump-bottom", "toolbar.jumpBottom")}
      </div>
      <div class="chatgpt-toolkit-search">
        <div class="chatgpt-toolkit-search-row">
          <input type="search" id="chatgpt-toolkit-search-input" class="chatgpt-toolkit-search-input" placeholder="${t("toolbar.searchPlaceholder")}" />
          <button type="button" class="chatgpt-toolkit-search-btn" data-action="search" title="${t("toolbar.searchTitle")}">${t("toolbar.search")}</button>
        </div>
        <div class="chatgpt-toolkit-search-nav" hidden>
          <button type="button" id="chatgpt-toolkit-search-prev" class="chatgpt-toolkit-nav-btn" data-action="search-prev" disabled title="${t("toolbar.searchPrevTitle")}">${t("toolbar.searchPrev")}</button>
          <span id="chatgpt-toolkit-search-result" class="chatgpt-toolkit-search-result" role="status"></span>
          <button type="button" id="chatgpt-toolkit-search-next" class="chatgpt-toolkit-nav-btn" data-action="search-next" disabled title="${t("toolbar.searchNextTitle")}">${t("toolbar.searchNext")}</button>
        </div>
        <div class="chatgpt-toolkit-search-details" hidden>
          <select id="chatgpt-toolkit-search-role" aria-label="${t("search.roleFilter")}">
            <option value="all">${t("search.allRoles")}</option>
            <option value="user">${messageRoleLabel("user")}</option>
            <option value="assistant">${messageRoleLabel("assistant")}</option>
          </select>
          <ol id="chatgpt-toolkit-search-results" class="chatgpt-toolkit-search-results"></ol>
        </div>
      </div>
      <div class="chatgpt-toolkit-actions chatgpt-toolkit-reading-actions">
        ${button("reply-outline", "reading.outline")}
        ${button("message-bookmarks", "reading.bookmarks")}
        ${button("select-export", "reading.selectExport")}
        ${button("reply-compare", "reading.compare")}
        ${button("excerpt-basket", "reading.excerpts")}
        ${button("conversation-recap", "reading.recap")}
      </div>
      <div class="chatgpt-toolkit-actions">
        ${button("export-markdown", "toolbar.exportMarkdown", "primary")}
        ${button("export", "toolbar.export")}
        ${button("collapse", "toolbar.collapse")}
        ${button("restore", "toolbar.restore")}
        ${button("prompt-library", "toolbar.promptLibrary")}
        ${button("resume-reading", "reading.resume")}
        ${button("history-scan", "toolbar.historyLoad")}
        ${button("offline-export", "reading.offline")}
        <button type="button" class="chatgpt-toolkit-button" data-action="timeline-toggle">
          ${t(timelineState.visible ? "toolbar.timelineHide" : "toolbar.timelineShow")}
        </button>
      </div>
      <p id="${STATUS_ID}" class="chatgpt-toolkit-status" role="status"></p>
      <div class="chatgpt-toolkit-toolbar-footer">
        <label class="chatgpt-toolkit-language" for="chatgpt-toolkit-language-select">
          <span class="chatgpt-toolkit-language-label">${t("language.label")}</span>
          <select id="chatgpt-toolkit-language-select" class="chatgpt-toolkit-language-select">
            ${getToolbarLanguageOptionsMarkup()}
          </select>
        </label>
        ${button("settings", "toolbar.settings")}
      </div>
      <span class="chatgpt-toolkit-memory-indicator" hidden>${t("toolbar.collapseMemoryBadge")}</span>
      <div class="chatgpt-toolkit-cta-row">
        <button type="button" class="chatgpt-toolkit-cta-btn" data-action="open-star-project" data-toolkit-label="toolbar.starProject">${t("toolbar.starProject")}</button>
        <button type="button" class="chatgpt-toolkit-cta-btn" data-action="open-feedback" data-toolkit-label="toolbar.feedback">${t("toolbar.feedback")}</button>
      </div>
    </div>
  `;

  container.addEventListener("click", (event) => {
    const target = event.target;
    const actionTarget =
      target instanceof Element
        ? target.closest("[data-action]")
        : target instanceof Node && target.parentElement
          ? target.parentElement.closest("[data-action]")
          : null;

    if (!(actionTarget instanceof HTMLElement)) {
      return;
    }
    const action = actionTarget.dataset.action;
    if (!action) {
      return;
    }

    const actionHandlers = {
      minimize: () => minimizeToolbar(),
      collapse: () => collapseOldMessages(),
      restore: () => restoreMessages(),
      export: () => exportMessages(),
      "export-markdown": () => exportMessages("markdown"),
      "jump-top": () => scrollConversationEdge(false),
      "jump-bottom": () => scrollConversationEdge(true),
      "reply-outline": () => void openReadingTools("outline"),
      "message-bookmarks": () => void openReadingTools("bookmarks"),
      "select-export": () => void openReadingTools("selectExport"),
      "reply-compare": () => void openReadingTools("compare"),
      "excerpt-basket": () => void openReadingTools("excerpts"),
      "conversation-recap": () => void openReadingTools("recap"),
      "resume-reading": () => void resumeConversationReading(),
      "history-scan": () => void toggleHistoryScan(),
      "offline-export": () => void openReadingTools("offline"),
      "prompt-library": () => void openPromptModal(),
      "timeline-toggle": () => toggleTimelineVisibility(),
      settings: () => openSettingsModal(),
      "open-star-project": () => openToolkitLink(TOOLKIT_REPO_URL),
      "open-feedback": () => openToolkitLink(TOOLKIT_FEEDBACK_URL),
      search: () => {
        const input = document.getElementById('chatgpt-toolkit-search-input');
        if (input) performSearch(input.value);
      },
      "search-prev": () => navigateToPrevMatch(),
      "search-next": () => navigateToNextMatch(),
    };

    const handler = actionHandlers[action];
    if (handler) handler();
  });

  // 监听搜索输入框的回车事件
  container.addEventListener("keydown", (event) => {
    const target = event.target;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      minimizeToolbar();
    }
    if (target.id === 'chatgpt-toolkit-search-input' && event.key === 'Enter') {
      performSearch(target.value);
    }
  });

  container.addEventListener("input", (event) => {
    if (event.target.id === "chatgpt-toolkit-search-input" && !event.target.value && state.searchQuery) {
      performSearch("");
    }
  });

  container.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) return;
    if (target.id === "chatgpt-toolkit-search-role") performSearch(state.searchQuery);
    if (target.id === "chatgpt-toolkit-language-select") {
      setLanguagePreference(target.value, { persist: true, refresh: true });
    }
  });

  return container;
};

const scrollConversationEdge = (latest) => {
  const root = resolveTimelineScrollRoot();
  if (root) {
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
    root.scrollTo({ top: latest ? root.scrollHeight : getVirtualCollapseTop(), behavior });
  }
};

const buildMinimizedButton = () => {
  const button = document.createElement("button");
  button.id = MINIMIZED_ID;
  button.type = "button";
  button.className = "chatgpt-toolkit-minimized";
  button.title = t("toolbar.expandAria");
  button.setAttribute("aria-label", button.title);
  button.setAttribute("aria-controls", TOOLKIT_ID);
  button.innerHTML = '<span class="chatgpt-toolkit-minimized-mark" aria-hidden="true"><span></span></span>';
  return button;
};

const applyMinimizedPosition = (button) => {
  const position = loadMinimizedPosition();
  const style = getComputedStyle(button);
  const width = parseFloat(style.width);
  const height = parseFloat(style.height);
  const right = window.innerWidth - width - TOOLKIT_LAUNCHER_MARGIN;
  let left = right;
  if (position?.free && Number.isFinite(position.left)) {
    left = position.left;
  } else if (position?.edge === "left" ||
      !position?.edge && Number.isFinite(position?.left) && position.left + 24 <= window.innerWidth / 2) {
    left = TOOLKIT_LAUNCHER_MARGIN;
  }

  const top = Number.isFinite(position?.top) ? position.top : window.innerHeight - height - 72;
  const bounded = clampFloatingButtonPosition(left, top, width, height);
  setFloatingButtonPosition(button, bounded.left, bounded.top);
};

const ensureMinimizedButton = () => {
  const existingButton = document.getElementById(MINIMIZED_ID);
  if (existingButton) {
    return existingButton;
  }

  if (!document.body) {
    return null;
  }

  const button = buildMinimizedButton();
  document.body.appendChild(button);
  applyMinimizedPosition(button);
  enableDrag(button);
  syncToolkitTheme();
  return button;
};

const applyToolbarVisibility = () => {
  const toolbar = document.getElementById(TOOLKIT_ID);
  const minimized = ensureMinimizedButton();
  if (!(toolbar instanceof HTMLElement) || !(minimized instanceof HTMLElement)) {
    return;
  }

  toolbar.classList.toggle("is-hidden", Boolean(state.isMinimized));
  minimized.classList.toggle("is-visible", Boolean(state.isMinimized));
  if (state.isMinimized) {
    ensureButtonVisible(minimized);
  }
};

const minimizeToolbar = () => {
  state.isMinimized = true;
  saveToolbarMinimizedState(true);
  applyToolbarVisibility();
  document.getElementById(MINIMIZED_ID)?.focus({ preventScroll: true });
};

const expandToolbar = () => {
  state.isMinimized = false;
  saveToolbarMinimizedState(false);
  applyToolbarVisibility();
  document.querySelector("#" + TOOLKIT_ID + ' [data-action="minimize"]')?.focus({ preventScroll: true });
};

const clampFloatingButtonPosition = (left, top, width, height) => {
  const margin = TOOLKIT_LAUNCHER_MARGIN;
  const maxLeft = Math.max(margin, window.innerWidth - width - margin);
  const maxTop = Math.max(margin, window.innerHeight - height - margin);
  return {
    left: Math.min(Math.max(left, margin), maxLeft),
    top: Math.min(Math.max(top, margin), maxTop),
  };
};

const enableDrag = (button) => {
  const DRAG_THRESHOLD = 5; // 拖拽阈值：超过5px才判定为拖拽
  let isDragging = false;
  let moved = false;
  let suppressClick = false;
  let startX = 0;
  let startY = 0;
  let startLeft = 0;
  let startTop = 0;
  let pendingLeft = 0;
  let pendingTop = 0;
  let buttonWidth = 0;
  let buttonHeight = 0;
  const baseTransform = "";

  const dragController = createRafDragController(({ translateX, translateY }) => {
    applyDragTransform(button, translateX, translateY, baseTransform);
  });

  const onPointerMove = (event) => {
    if (!isDragging) {
      return;
    }

    const deltaX = event.clientX - startX;
    const deltaY = event.clientY - startY;

    // 只有超过阈值才判定为拖拽
    if (!moved) {
      const distanceSquared = deltaX * deltaX + deltaY * deltaY;
      if (distanceSquared < DRAG_THRESHOLD * DRAG_THRESHOLD) {
        return; // 未超过阈值，不算拖拽
      }
      moved = true; // 超过阈值，标记为拖拽
      suppressClick = true;
      minimizedButtonState.dragging = true;
      button.classList.add("is-dragging");
      button.style.willChange = "transform";
      button.style.pointerEvents = "none";
      document.documentElement.style.userSelect = "none";
    }

    const nextPosition = clampFloatingButtonPosition(
      startLeft + deltaX,
      startTop + deltaY,
      buttonWidth,
      buttonHeight
    );
    pendingLeft = nextPosition.left;
    pendingTop = nextPosition.top;
    dragController.schedule({
      translateX: nextPosition.left - startLeft,
      translateY: nextPosition.top - startTop,
    });
  };

  const onPointerUp = (event) => {
    if (!isDragging) {
      return;
    }
    isDragging = false;
    minimizedButtonState.pointerDown = false;
    document.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("pointerup", onPointerUp);
    document.removeEventListener("pointercancel", onPointerUp);
    dragController.cancel();
    minimizedButtonState.dragging = false;
    button.classList.remove("is-pointer-down");
    button.classList.remove("is-dragging");
    button.style.willChange = "";
    button.style.pointerEvents = "";
    document.documentElement.style.userSelect = "";

    if (moved && event.type !== "pointercancel") {
      const bounded = clampFloatingButtonPosition(pendingLeft, pendingTop, buttonWidth, buttonHeight);
      setFloatingButtonPosition(button, bounded.left, bounded.top, true);
    } else {
      resetDragTransform(button, baseTransform);
    }

    setTimeout(() => {
      moved = false;
      suppressClick = false;
    }, 0);
  };

  button.style.touchAction = "none";
  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    isDragging = true;
    minimizedButtonState.pointerDown = true;
    moved = false;
    button.classList.add("is-pointer-down");
    const rect = button.getBoundingClientRect();
    startLeft = rect.left;
    startTop = rect.top;
    pendingLeft = rect.left;
    pendingTop = rect.top;
    buttonWidth = rect.width;
    buttonHeight = rect.height;
    startX = event.clientX;
    startY = event.clientY;
    resetDragTransform(button, baseTransform);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", onPointerUp);
  });

  button.addEventListener("click", () => {
    if (moved || suppressClick) {
      suppressClick = false;
      return;
    }
    expandToolbar();
  });
};
const attachToolbar = () => {
  if (document.getElementById(TOOLKIT_ID)) {
    return;
  }
  if (!document.body) {
    return;
  }
  observeThemeOnBodyIfNeeded();
  const toolbar = buildToolbar();
  document.body.appendChild(toolbar);
  updateTimelineToggleButton();
  ensureMinimizedButton();
  applyToolbarVisibility();
  refreshToolbarLocalization();
  refreshCollapseMemoryIndicator();
  syncToolkitTheme();
};

const openToolkitLink = (url) => {
  if (!url) {
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
};

const openSettingsModal = () => {
  let modal = document.getElementById("chatgpt-toolkit-settings-modal");
  if (!modal) {
    modal = document.createElement("section");
    modal.id = "chatgpt-toolkit-settings-modal";
    modal.className = "chatgpt-toolkit-prompt-modal";
    document.body.appendChild(modal);

    modal.addEventListener("click", (e) => {
      const actionTarget = e.target.closest("[data-settings-action]");
      if (actionTarget) {
        if (actionTarget.dataset.settingsAction === "close") {
          modal.classList.remove("is-visible");
        }
      }
    });

    if (typeof detectChatGPTTheme === "function" && typeof applyToolkitTheme === "function") {
      const currentTheme = detectChatGPTTheme();
      modal.setAttribute("data-toolkit-theme", currentTheme);
    }
  }

  const render = () => {
    modal.innerHTML = `
      <div class="chatgpt-toolkit-prompt-backdrop" data-settings-action="close"></div>
      <div class="chatgpt-toolkit-prompt-panel" role="dialog" aria-modal="true" aria-label="${t("settings.title")}" style="max-width: 480px;">
        <div class="chatgpt-toolkit-prompt-header">
          <strong>${t("settings.title")}</strong>
          <button type="button" class="chatgpt-toolkit-prompt-close" data-settings-action="close">${t("settings.close")}</button>
        </div>
        <div class="chatgpt-toolkit-prompt-list" style="padding: 16px; padding-bottom: 24px; overflow-y: auto;">
          
          <div class="chatgpt-toolkit-form-group">
            <label class="chatgpt-toolkit-form-label">${t("settings.keepLatest.label")}</label>
            <input type="number" id="toolkit-setting-keepLatest" class="chatgpt-toolkit-input" value="${state.keepLatest || 20}" min="1" max="1000" />
            <p class="chatgpt-toolkit-form-desc">${t("settings.keepLatest.desc")}</p>
          </div>

          <div class="chatgpt-toolkit-form-group">
            <label class="chatgpt-toolkit-form-label">${t("settings.autoReoptimizeBuffer.label")}</label>
            <input type="number" id="toolkit-setting-buffer" class="chatgpt-toolkit-input" value="${COLLAPSE_AUTO_REOPTIMIZE_BUFFER || 10}" min="1" max="1000" />
            <p class="chatgpt-toolkit-form-desc">${t("settings.autoReoptimizeBuffer.desc")}</p>
          </div>

          <div class="chatgpt-toolkit-form-group">
            <label class="chatgpt-toolkit-form-label">${t("settings.timelineVisibleNodeCapacity.label")}</label>
            <input type="number" id="toolkit-setting-timelineCapacity" class="chatgpt-toolkit-input" value="${TIMELINE_VISIBLE_NODE_CAPACITY || 10}" min="1" max="100" />
            <p class="chatgpt-toolkit-form-desc">${t("settings.timelineVisibleNodeCapacity.desc")}</p>
          </div>

          <div class="chatgpt-toolkit-form-group">
            <label class="chatgpt-toolkit-form-label">${t("settings.timelineMaxNodes.label")}</label>
            <input type="number" id="toolkit-setting-timelineMaxNodes" class="chatgpt-toolkit-input" value="${TIMELINE_MAX_NODES || 20}" min="1" max="100" />
            <p class="chatgpt-toolkit-form-desc">${t("settings.timelineMaxNodes.desc")}</p>
          </div>

          <div class="chatgpt-toolkit-form-group">
            <label class="chatgpt-toolkit-form-label">${t("settings.collapseMemoryRetentionDays.label")}</label>
            <input type="number" id="toolkit-setting-retentionDays" class="chatgpt-toolkit-input" value="${Math.floor((COLLAPSE_MEMORY_RETENTION_MS || 864000000) / 86400000)}" min="1" max="365" />
            <p class="chatgpt-toolkit-form-desc">${t("settings.collapseMemoryRetentionDays.desc")}</p>
          </div>

        </div>
        <div class="chatgpt-toolkit-prompt-footer">
          <span></span>
          <div class="chatgpt-toolkit-prompt-footer-actions">
            <button type="button" class="chatgpt-toolkit-settings-save">${t("settings.save")}</button>
          </div>
        </div>
      </div>
    `;

    const saveBtn = modal.querySelector(".chatgpt-toolkit-settings-save");
    saveBtn.addEventListener("click", () => {
      const kl = parseInt(document.getElementById("toolkit-setting-keepLatest").value, 10);
      const buf = parseInt(document.getElementById("toolkit-setting-buffer").value, 10);
      const tc = parseInt(document.getElementById("toolkit-setting-timelineCapacity").value, 10);
      const tmn = parseInt(document.getElementById("toolkit-setting-timelineMaxNodes").value, 10);
      const rd = parseInt(document.getElementById("toolkit-setting-retentionDays").value, 10);
      
      if (typeof saveToolkitConfig === "function") {
        saveToolkitConfig({
          keepLatest: kl > 0 ? kl : 20,
          autoReoptimizeBuffer: buf > 0 ? buf : 10,
          timelineVisibleNodeCapacity: tc > 0 ? tc : 10,
          timelineMaxNodes: tmn > 0 ? tmn : 20,
          collapseMemoryRetentionDays: rd > 0 ? rd : 10,
        });
      }

      if (typeof updateStatusByKey === "function") {
        updateStatusByKey("settings.saved", "success");
      }
      modal.classList.remove("is-visible");
    });
  };

  render();
  setTimeout(() => modal.classList.add("is-visible"), 10);
};


// 标志位：避免重复添加 resize 监听器
