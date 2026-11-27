/*
 * ChatGPT Conversation Toolkit - Internationalization
 */
const DEFAULT_TOOLKIT_LANGUAGE = "en";
const TOOLKIT_LANGUAGE_AUTO = "auto";
const TOOLKIT_SUPPORTED_LANGUAGES = ["en", "zh-CN"];

const i18nState = {
  preference: TOOLKIT_LANGUAGE_AUTO,
  detected: DEFAULT_TOOLKIT_LANGUAGE,
  locale: DEFAULT_TOOLKIT_LANGUAGE,
};

const I18N_MESSAGES = {
  en: {
    "language.label": "Language",
    "language.auto": "Browser default",
    "language.autoWithLocale": "Browser default ({language})",
    "language.english": "English",
    "language.chinese": "Chinese (Simplified)",

    "toolbar.title": "ChatGPT Toolkit",
    "toolbar.subtitle": "Long threads · Search · Export · Timeline",
    "toolbar.minimize": "Hide",
    "toolbar.minimizeAria": "Hide toolkit",
    "toolbar.expandAria": "Open ChatGPT Toolkit",
    "toolbar.collapse": "Fold older",
    "toolbar.restore": "Restore",
    "toolbar.export": "JSON",
    "toolbar.exportMarkdown": "Markdown",
    "toolbar.jumpTop": "Top",
    "toolbar.jumpBottom": "Latest",
    "status.exportEmpty": "No messages to export.",
    "status.exportLoaded": "Exported {count} loaded messages.",
    "status.searchLoaded": "Search covers messages currently loaded in the page.",
    "export.heading": "ChatGPT conversation",
    "reading.outline": "Reply outline",
    "reading.compare": "Compare",
    "toolbar.historyLoad": "Load history",
    "toolbar.historyCancel": "Cancel loading",
    "status.historyNotNeeded": "This page does not use paginated history.",
    "status.historyScanning": "Loading history. {count} turns found…",
    "status.historyReady": "History scan finished. {count} turns indexed.",
    "status.historyPartial": "{count} turns indexed. Older messages may still be unloaded.",
    "status.historyCanceled": "Loading canceled. Kept {count} indexed turns.",
    "status.searchIndexed": "Search covers indexed and currently loaded messages.",
    "status.exportIndexed": "Exported {count} indexed or loaded messages.",
    "reading.offline": "Offline HTML",
    "reading.offlineDownload": "Download HTML",
    "reading.offlineCancel": "Cancel export",
    "reading.offlineImages": "Embed images from currently loaded messages",
    "reading.offlineHelp": "Offline HTML includes indexed text. Enable images to embed supported images from currently loaded messages.",
    "reading.offlinePartial": "This file includes loaded or indexed messages. Older content may be missing.",
    "reading.historySnapshot": "This file contains the messages collected during the in-page history scan.",
    "reading.offlineProgress": "Embedded {count} images. {missing} unavailable.",
    "reading.offlineReady": "HTML ready: {count} messages, {images} embedded images, {missing} unavailable.",
    "reading.offlineMissing": "Image unavailable offline",
    "reading.offlineCanceled": "Export canceled.",
    "reading.excerpts": "Excerpts",
    "reading.recap": "Recap",
    "reading.resume": "Resume",
    "reading.compareHelp": "Choose two replies. Your choices stay while this page is open, so you can scroll to load another reply.",
    "reading.beforeVersion": "Earlier reply",
    "reading.afterVersion": "Later reply",
    "reading.chooseReply": "Choose a reply",
    "reading.diffSame": "The two replies have identical text.",
    "reading.copyExcerpt": "Copy paragraph",
    "reading.copied": "Copied.",
    "reading.copyFailed": "Copy failed. Select the text and copy it manually.",
    "reading.saveExcerpt": "Save excerpt",
    "reading.askSelection": "Ask about selection",
    "reading.excerptSaved": "Added to excerpts.",
    "reading.excerptsEmpty": "No excerpts yet. Select text in a message to add one.",
    "reading.excerptUp": "Move up",
    "reading.excerptDown": "Move down",
    "reading.removeExcerpt": "Remove excerpt",
    "reading.exportExcerpts": "Export excerpts",
    "reading.source": "Source",
    "reading.storageFailed": "Local storage is unavailable.",
    "reading.noComposer": "No editable chat input was found.",
    "reading.quoteInserted": "Added the selection as a quote in the chat input.",
    "reading.noResume": "No saved reading position. Scroll the conversation to create one.",
    "reading.resumed": "Returned to your saved reading position.",
    "reading.recapEmpty": "This conversation currently has no bookmarks or loaded headings.",
    "status.collapseScanning": "Locating recent conversation turns…",
    "status.collapseVisible": "Older history folded. The latest {count} turns are visible.",
    "status.collapseScanIncomplete": "The recent turns could not all be located. Try a smaller number in Settings.",
    "status.collapseCanceled": "Folding canceled.",
    "reading.bookmarks": "Bookmarks",
    "reading.selectExport": "Select to export",
    "reading.noHeadings": "The loaded replies have no headings.",
    "reading.noMessages": "No messages available to bookmark.",
    "reading.noBookmarks": "This conversation has no bookmarks.",
    "reading.loaded": "Showing messages currently loaded in the page.",
    "reading.jumpUnavailable": "This message could not be located. Scroll near it and try again.",
    "reading.download": "Export {count} selected",
    "reading.selectAll": "Select all",
    "reading.clearSelection": "Clear",
    "reading.selectionNote": "This file contains the messages selected for export.",
    "reading.selectedExported": "Exported {count} selected messages.",
    "reading.needsConversation": "Open a saved ChatGPT conversation to add bookmarks.",
    "reading.chooseMessage": "Choose a message",
    "reading.notePlaceholder": "Note (optional)",
    "reading.saveBookmark": "Save bookmark",
    "reading.bookmarkSaved": "Bookmark saved.",
    "reading.editNote": "Edit note",
    "reading.removeBookmark": "Remove bookmark",
    "reading.attachment": "Message with attachment",
    "reading.loading": "Loading bookmarks…",
    "reading.storageError": "Bookmark storage is unavailable. Try reloading the extension.",
    "search.allRoles": "All messages",
    "search.roleFilter": "Author filter",
    "search.results": "Search results",
    "export.role.user": "User",
    "export.role.assistant": "Assistant",
    "export.role.unknown": "Message",
    "export.mountedNote": "This file contains messages loaded in the page at export time.",
    "toolbar.promptLibrary": "Prompt Library",
    "toolbar.timelineShow": "Show Timeline",
    "toolbar.timelineHide": "Hide Timeline",
    "toolbar.settings": "Settings",
    "toolbar.searchPlaceholder": "Search messages...",
    "toolbar.search": "Search",
    "toolbar.searchTitle": "Search",
    "toolbar.searchPrev": "Prev",
    "toolbar.searchPrevTitle": "Previous match",
    "toolbar.searchNext": "Next",
    "toolbar.searchNextTitle": "Next match",
    "toolbar.ready": "Ready.",
    "toolbar.tip": "Tip: optimization hides older messages, but export still includes them.",
    "toolbar.collapseMemoryBadge": "Auto-optimize enabled",
    "toolbar.collapseMemoryHint": "This conversation will auto-optimize when reopened.",
    "toolbar.starProject": "Project",
    "toolbar.starProjectAria": "Open the GitHub repository and star the project",
    "toolbar.feedback": "Feedback",
    "toolbar.feedbackAria": "Open the GitHub issue page to share an optimization suggestion",

    "status.collapseNoNeed": "There are not enough messages to optimize.",
    "status.collapseDone": "Optimized: hid {count} older messages.",
    "status.restoreNone": "There are no hidden messages to restore.",
    "status.restoreDone": "All hidden messages have been restored.",
    "status.restoreMemoryCleared": "Auto-optimization is disabled for this conversation.",
    "status.restoreDoneMemoryCleared": "Hidden messages restored. Auto-optimization is disabled for this conversation.",
    "status.exportStarted": "Export started. Check your downloads.",
    "status.searchRestoreFirst": "Restore hidden messages before using search.",
    "status.searchNoMatch": "No matches found.",
    "status.promptCopyMissing": "Copy failed: prompt not found.",
    "status.promptCopyBlocked": "Copy failed: clipboard access is not available.",
    "status.promptCopyDone": "Copied prompt: {title}",
    "status.promptAddEmpty": "Add failed: prompt content cannot be empty.",
    "status.promptAddDone": "Prompt added.",
    "status.promptDeleteDone": "Prompt deleted.",
    "status.promptExportDone": "Prompt library exported as JSON.",
    "status.promptImportEmpty": "Import failed: the JSON file has no usable prompts.",
    "status.promptImportNoNew": "Import complete: nothing new was added.",
    "status.promptImportDone": "Import complete: added {count} prompts.",
    "status.promptImportInvalid": "Import failed: invalid JSON format.",
    "status.latexCopyDone": "LaTeX copied.",
    "status.latexCopyMissing": "Copy failed: no LaTeX source found.",
    "status.latexCopyBlocked": "Copy failed: clipboard access is not available.",

    "search.noMatch": "No matches",

    "latex.copy": "Copy LaTeX",
    "latex.copyAria": "Copy this formula as LaTeX",

    "timeline.title": "Timeline",
    "timeline.ariaLabel": "Conversation timeline",
    "timeline.hintNoMore": "No more messages.",
    "timeline.hintRestore": "Restore hidden messages first.",
    "timeline.indexedCountAria": "Message {current} of {total} found. Scroll the conversation to reveal more.",
    "timeline.jumpUnavailable": "Scroll near this message and try again.",
    "timeline.countAria": "Current node {current}, total user messages {total}",
    "timeline.jumpAria": "Jump to user message {index}",
    "timeline.previewFallback": "User message {index}",

    "prompt.untitled": "Untitled Prompt",
    "prompt.uncategorized": "Uncategorized",
    "prompt.toastCopyDone": "Copied",
    "prompt.toastCopyFailed": "Copy failed",
    "prompt.title": "Prompt Library",
    "prompt.modalAria": "Prompt library",
    "prompt.close": "Close",
    "prompt.searchPlaceholder": "Search title / content / category",
    "prompt.allCategories": "All categories",
    "prompt.sortUpdatedDesc": "Recently updated",
    "prompt.sortUpdatedAsc": "Oldest updated",
    "prompt.sortTitleAsc": "Title A-Z",
    "prompt.sortTitleDesc": "Title Z-A",
    "prompt.sortCategoryAsc": "Category",
    "prompt.empty": "No prompts available yet.",
    "prompt.titlePlaceholder": "Title (optional)",
    "prompt.categoryPlaceholder": "Category (optional)",
    "prompt.contentPlaceholder": "Enter prompt content",
    "prompt.add": "Add Prompt",
    "prompt.count": "{visible} / {total}",
    "prompt.importJson": "Import JSON",
    "prompt.exportJson": "Export JSON",
    "prompt.delete": "Delete",
    "prompt.itemMetaWithTime": "{category} · {time} · Click to copy",
    "prompt.itemMetaNoTime": "{category} · Click to copy",
    "prompt.deleteConfirm": "Delete prompt “{title}”?",

    "folder.defaultName": "New Folder {index}",
    "folder.managerLabel": "Folders",
    "folder.ungrouped": "Ungrouped",
    "folder.create": "New",
    "folder.menuRename": "Rename",
    "folder.menuDelete": "Delete",
    "folder.menuOpenAria": "Open folder menu",
    "folder.emptyHint": "Drop conversations here",
    "folder.createPrompt": "Enter a folder name",
    "folder.renamePrompt": "Rename folder",
    "folder.deleteConfirm": "Delete folder “{name}”? Conversations inside it will move back to Ungrouped.",

    "settings.title": "Configuration Settings",
    "settings.close": "Close",
    "settings.save": "Save",
    "settings.saved": "Settings saved.",
    "settings.keepLatest.label": "Keep Latest Messages",
    "settings.keepLatest.desc": "How many recent turns to keep on the current layout, or messages on the legacy layout.",
    "settings.autoReoptimizeBuffer.label": "Auto Re-optimize Buffer",
    "settings.autoReoptimizeBuffer.desc": "Trigger auto collapse after this many new messages.",
    "settings.timelineVisibleNodeCapacity.label": "Timeline Visible Capacity",
    "settings.timelineVisibleNodeCapacity.desc": "The number of nodes visible in the timeline track.",
    "settings.timelineMaxNodes.label": "Timeline Max Nodes",
    "settings.timelineMaxNodes.desc": "Maximum number of messages sampled in the timeline.",
    "settings.collapseMemoryRetentionDays.label": "Memory Retention Days",
    "settings.collapseMemoryRetentionDays.desc": "How many days to remember auto-optimization per conversation.",
  },
  "zh-CN": {
    "language.label": "语言",
    "language.auto": "跟随浏览器",
    "language.autoWithLocale": "跟随浏览器（{language}）",
    "language.english": "English",
    "language.chinese": "简体中文",

    "toolbar.title": "ChatGPT 工具",
    "toolbar.subtitle": "长会话 · 搜索 · 导出 · 时间线",
    "toolbar.minimize": "收起",
    "toolbar.minimizeAria": "收起工具",
    "toolbar.expandAria": "展开 ChatGPT 工具",
    "toolbar.collapse": "折叠旧消息",
    "toolbar.restore": "恢复消息",
    "toolbar.export": "导出 JSON",
    "toolbar.exportMarkdown": "导出 Markdown",
    "toolbar.jumpTop": "回到顶部",
    "toolbar.jumpBottom": "最新消息",
    "status.exportEmpty": "当前没有可导出的消息。",
    "status.exportLoaded": "已导出当前加载的 {count} 条消息。",
    "status.searchLoaded": "搜索范围为当前页面已加载的消息。",
    "export.heading": "ChatGPT 对话",
    "reading.outline": "回复目录",
    "reading.compare": "两版对照",
    "toolbar.historyLoad": "载入历史",
    "toolbar.historyCancel": "取消加载",
    "status.historyNotNeeded": "当前页面无需分段加载历史。",
    "status.historyScanning": "正在载入历史，已识别 {count} 轮…",
    "status.historyReady": "历史扫描完成，当前已索引 {count} 轮。",
    "status.historyPartial": "本次已索引 {count} 轮，较早内容可能尚未加载。",
    "status.historyCanceled": "历史加载已取消。保留已识别的 {count} 轮。",
    "status.searchIndexed": "搜索范围为已索引及页面已加载的消息。",
    "status.exportIndexed": "已导出 {count} 条已索引或已加载的消息。",
    "reading.offline": "离线图文",
    "reading.offlineDownload": "下载 HTML",
    "reading.offlineCancel": "取消导出",
    "reading.offlineImages": "嵌入当前已加载消息里的图片",
    "reading.offlineHelp": "离线 HTML 可包含已索引的文字。勾选图片后，扩展会尝试保存当前已加载消息中的图片。",
    "reading.offlinePartial": "此文件包含已加载或已索引的消息。更早的内容可能未包含。",
    "reading.historySnapshot": "此文件包含网页历史扫描时已取得的消息。",
    "reading.offlineProgress": "已嵌入 {count} 张图片，{missing} 张未取得。",
    "reading.offlineReady": "已生成 {count} 条消息的 HTML，嵌入 {images} 张图片，{missing} 张未取得。",
    "reading.offlineMissing": "图片未能保存",
    "reading.offlineCanceled": "已取消导出。",
    "reading.excerpts": "摘录篮",
    "reading.recap": "回顾卡",
    "reading.resume": "接着读",
    "reading.compareHelp": "选择两条回复。已选版本在本次打开的网页中保留，可以关闭面板、滚动加载另一条回复后再比较。",
    "reading.beforeVersion": "较早版本",
    "reading.afterVersion": "较晚版本",
    "reading.chooseReply": "选择回复",
    "reading.diffSame": "这两个版本的文本相同。",
    "reading.copyExcerpt": "复制这一段",
    "reading.copied": "已复制。",
    "reading.copyFailed": "无法复制，请选中文字手动复制。",
    "reading.saveExcerpt": "加入摘录篮",
    "reading.askSelection": "继续追问",
    "reading.excerptSaved": "已加入摘录篮。",
    "reading.excerptsEmpty": "还没有摘录。在消息里选中文字即可添加。",
    "reading.excerptUp": "上移",
    "reading.excerptDown": "下移",
    "reading.removeExcerpt": "移除摘录",
    "reading.exportExcerpts": "导出摘录",
    "reading.source": "来源",
    "reading.storageFailed": "本地存储暂不可用。",
    "reading.noComposer": "没有找到可编辑的聊天输入框。",
    "reading.quoteInserted": "已将选中的文字作为引用加入输入框。",
    "reading.noResume": "这段对话还没有阅读进度。滚动阅读后可接着读。",
    "reading.resumed": "已返回上次阅读的位置。",
    "reading.recapEmpty": "这段对话暂无书签和已加载的章节标题。",
    "status.collapseScanning": "正在定位最近的提问轮次…",
    "status.collapseVisible": "已折叠更早的内容，当前保留最近 {count} 轮。",
    "status.collapseScanIncomplete": "未能定位完整的保留范围。试着在设置里减少保留轮数后重试。",
    "status.collapseCanceled": "已取消折叠。",
    "reading.bookmarks": "消息书签",
    "reading.selectExport": "勾选导出",
    "reading.noHeadings": "当前回复里没有可跳转的标题。",
    "reading.noMessages": "当前对话还没有可添加书签的消息。",
    "reading.noBookmarks": "这段对话还没有书签。",
    "reading.loaded": "当前仅显示页面已加载的消息。",
    "reading.jumpUnavailable": "这条消息暂时无法定位。滚动到附近后可重试。",
    "reading.download": "导出选中的 {count} 条",
    "reading.selectAll": "全选",
    "reading.clearSelection": "清空",
    "reading.selectionNote": "此文件包含手动选中的消息。",
    "reading.selectedExported": "已导出选中的 {count} 条消息。",
    "reading.needsConversation": "请打开一段已保存的 ChatGPT 对话再添加书签。",
    "reading.chooseMessage": "选择一条消息",
    "reading.notePlaceholder": "备注（可选）",
    "reading.saveBookmark": "保存书签",
    "reading.bookmarkSaved": "已保存书签。",
    "reading.editNote": "编辑备注",
    "reading.removeBookmark": "移除书签",
    "reading.attachment": "附件消息",
    "reading.loading": "正在读取书签…",
    "reading.storageError": "无法读取或保存书签。请尝试重新加载扩展。",
    "search.allRoles": "全部消息",
    "search.roleFilter": "消息角色筛选",
    "search.results": "搜索结果",
    "export.role.user": "提问",
    "export.role.assistant": "回复",
    "export.role.unknown": "消息",
    "export.mountedNote": "此文件包含导出时页面已加载的消息。",
    "toolbar.promptLibrary": "Prompt 指令",
    "toolbar.timelineShow": "显示时间线",
    "toolbar.timelineHide": "隐藏时间线",
    "toolbar.settings": "设置",
    "toolbar.searchPlaceholder": "搜索消息内容...",
    "toolbar.search": "搜索",
    "toolbar.searchTitle": "搜索",
    "toolbar.searchPrev": "上一条",
    "toolbar.searchPrevTitle": "上一条",
    "toolbar.searchNext": "下一条",
    "toolbar.searchNextTitle": "下一条",
    "toolbar.ready": "准备就绪。",
    "toolbar.tip": "提示：优化会隐藏旧消息，导出时会自动包含隐藏内容。",
    "toolbar.collapseMemoryBadge": "本会话自动优化",
    "toolbar.collapseMemoryHint": "重新进入这个会话时，会自动执行长会话优化。",
    "toolbar.starProject": "项目主页",
    "toolbar.starProjectAria": "打开 GitHub 项目主页并点亮 Star",
    "toolbar.feedback": "反馈建议",
    "toolbar.feedbackAria": "打开 GitHub Issue 页面提交优化建议",

    "status.collapseNoNeed": "当前消息数量较少，无需优化。",
    "status.collapseDone": "已优化：隐藏 {count} 条旧消息。",
    "status.restoreNone": "没有需要恢复的消息。",
    "status.restoreDone": "已恢复所有消息。",
    "status.restoreMemoryCleared": "已关闭当前会话的自动优化记忆。",
    "status.restoreDoneMemoryCleared": "已恢复所有消息，并关闭当前会话的自动优化记忆。",
    "status.exportStarted": "导出已开始，请检查下载文件。",
    "status.searchRestoreFirst": "请先恢复隐藏消息，才能使用搜索功能。",
    "status.searchNoMatch": "未找到匹配。",
    "status.promptCopyMissing": "复制失败：未找到对应 Prompt。",
    "status.promptCopyBlocked": "复制失败：浏览器不允许访问剪贴板。",
    "status.promptCopyDone": "已复制 Prompt：{title}",
    "status.promptAddEmpty": "新增失败：Prompt 内容不能为空。",
    "status.promptAddDone": "已新增 Prompt 指令。",
    "status.promptDeleteDone": "已删除 Prompt 指令。",
    "status.promptExportDone": "Prompt 指令已导出为 JSON。",
    "status.promptImportEmpty": "导入失败：JSON 文件中没有可用 Prompt。",
    "status.promptImportNoNew": "导入完成：没有新增内容。",
    "status.promptImportDone": "导入完成：新增 {count} 条 Prompt。",
    "status.promptImportInvalid": "导入失败：请检查 JSON 格式。",
    "status.latexCopyDone": "已复制 LaTeX 公式。",
    "status.latexCopyMissing": "复制失败：未找到公式源码。",
    "status.latexCopyBlocked": "复制失败：浏览器不允许访问剪贴板。",

    "search.noMatch": "未找到匹配",

    "latex.copy": "复制 LaTeX",
    "latex.copyAria": "复制该公式的 LaTeX 源码",

    "timeline.title": "时间线",
    "timeline.ariaLabel": "对话时间线",
    "timeline.hintNoMore": "已经没有消息了",
    "timeline.hintRestore": "请恢复隐藏消息",
    "timeline.indexedCountAria": "当前第 {current} 条，已索引 {total} 条提问。滚动对话可继续索引。",
    "timeline.jumpUnavailable": "请滚动到这条消息附近后重试。",
    "timeline.countAria": "当前节点 {current}，总用户节点 {total}",
    "timeline.jumpAria": "跳转到第 {index} 条用户消息",
    "timeline.previewFallback": "用户消息 {index}",

    "prompt.untitled": "未命名指令",
    "prompt.uncategorized": "未分类",
    "prompt.toastCopyDone": "复制成功",
    "prompt.toastCopyFailed": "复制失败",
    "prompt.title": "Prompt 指令列表",
    "prompt.modalAria": "Prompt 指令列表",
    "prompt.close": "关闭",
    "prompt.searchPlaceholder": "搜索标题/内容/分类",
    "prompt.allCategories": "全部分类",
    "prompt.sortUpdatedDesc": "最近更新",
    "prompt.sortUpdatedAsc": "最早更新",
    "prompt.sortTitleAsc": "标题 A-Z",
    "prompt.sortTitleDesc": "标题 Z-A",
    "prompt.sortCategoryAsc": "分类排序",
    "prompt.empty": "暂无可用 Prompt。",
    "prompt.titlePlaceholder": "标题（可选）",
    "prompt.categoryPlaceholder": "分类（可选）",
    "prompt.contentPlaceholder": "输入 Prompt 内容",
    "prompt.add": "添加 Prompt",
    "prompt.count": "{visible} / {total} 条",
    "prompt.importJson": "导入 JSON",
    "prompt.exportJson": "导出 JSON",
    "prompt.delete": "删除",
    "prompt.itemMetaWithTime": "{category} · {time} · 单击复制",
    "prompt.itemMetaNoTime": "{category} · 单击复制",
    "prompt.deleteConfirm": "确认删除 Prompt「{title}」吗？",

    "folder.defaultName": "新文件夹 {index}",
    "folder.managerLabel": "文件夹",
    "folder.ungrouped": "未分组",
    "folder.create": "新建",
    "folder.menuRename": "重命名",
    "folder.menuDelete": "删除",
    "folder.menuOpenAria": "打开文件夹菜单",
    "folder.emptyHint": "拖动聊天到这里",
    "folder.createPrompt": "输入文件夹名称",
    "folder.renamePrompt": "重命名文件夹",
    "folder.deleteConfirm": "删除文件夹“{name}”？其中会话会回到未分组。",

    "settings.title": "常用配置",
    "settings.close": "关闭",
    "settings.save": "保存",
    "settings.saved": "设置已保存。",
    "settings.keepLatest.label": "保留最新消息数",
    "settings.keepLatest.desc": "新版 ChatGPT 按提问轮次保留，旧版按消息条数保留。",
    "settings.autoReoptimizeBuffer.label": "自动优化缓冲池",
    "settings.autoReoptimizeBuffer.desc": "超出保留最新消息数此数量后，触发自动折叠。",
    "settings.timelineVisibleNodeCapacity.label": "时间线可见节点数",
    "settings.timelineVisibleNodeCapacity.desc": "时间线轨道中同屏显示的最多节点数。",
    "settings.timelineMaxNodes.label": "时间线最大节点数",
    "settings.timelineMaxNodes.desc": "时间线中采样的历史消息最大节点数。",
    "settings.collapseMemoryRetentionDays.label": "记忆保留天数",
    "settings.collapseMemoryRetentionDays.desc": "单个会话开启自动优化的记忆保留天数。",
  },
};

const normalizeToolkitLanguage = (value) => {
  const nextValue = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!nextValue) {
    return null;
  }
  if (nextValue.startsWith("zh")) {
    return "zh-CN";
  }
  if (nextValue.startsWith("en")) {
    return "en";
  }
  return null;
};

const getLanguageDisplayName = (language) => {
  if (language === "zh-CN") {
    return t("language.chinese");
  }
  return t("language.english");
};

const detectToolkitLanguageFromBrowser = () => {
  const candidates = Array.isArray(navigator.languages) && navigator.languages.length > 0
    ? navigator.languages
    : [navigator.language];

  for (const candidate of candidates) {
    const normalized = normalizeToolkitLanguage(candidate);
    if (normalized && TOOLKIT_SUPPORTED_LANGUAGES.includes(normalized)) {
      return normalized;
    }
  }

  return DEFAULT_TOOLKIT_LANGUAGE;
};

const loadLanguagePreference = () => {
  try {
    const stored = localStorage.getItem(LANGUAGE_PREFERENCE_KEY);
    if (!stored) {
      return TOOLKIT_LANGUAGE_AUTO;
    }
    if (stored === TOOLKIT_LANGUAGE_AUTO) {
      return TOOLKIT_LANGUAGE_AUTO;
    }
    return normalizeToolkitLanguage(stored) || TOOLKIT_LANGUAGE_AUTO;
  } catch (error) {
    return TOOLKIT_LANGUAGE_AUTO;
  }
};

const saveLanguagePreference = (preference) => {
  try {
    localStorage.setItem(LANGUAGE_PREFERENCE_KEY, preference);
  } catch (error) {
    // Ignore storage write failures.
  }
};

const getCurrentLanguage = () => i18nState.locale;
const getLanguagePreference = () => i18nState.preference;

const formatMessageTemplate = (template, params = {}) =>
  template.replace(/\{(\w+)\}/g, (matched, key) => {
    const value = params[key];
    return value === null || value === undefined ? matched : String(value);
  });

const t = (key, params = {}) => {
  const locale = getCurrentLanguage();
  const localized =
    I18N_MESSAGES[locale]?.[key] ||
    I18N_MESSAGES[DEFAULT_TOOLKIT_LANGUAGE]?.[key] ||
    key;
  return formatMessageTemplate(localized, params);
};

const getLanguageMenuLabel = (preference) => {
  if (preference === TOOLKIT_LANGUAGE_AUTO) {
    return t("language.autoWithLocale", {
      language: getLanguageDisplayName(i18nState.detected),
    });
  }

  return getLanguageDisplayName(preference);
};

const refreshLocalizedUi = () => {
  if (typeof refreshToolbarLocalization === "function") {
    refreshToolbarLocalization();
  }
  if (typeof refreshTimelineLocalization === "function") {
    refreshTimelineLocalization();
  }
  if (typeof refreshPromptLocalization === "function") {
    refreshPromptLocalization();
  }
  if (typeof refreshFolderLocalization === "function") {
    refreshFolderLocalization();
  }
  if (typeof refreshLatexCopyLocalization === "function") {
    refreshLatexCopyLocalization();
  }
};

const setLanguagePreference = (preference, options = {}) => {
  const { persist = true, refresh = true } = options;
  const normalizedPreference =
    preference === TOOLKIT_LANGUAGE_AUTO
      ? TOOLKIT_LANGUAGE_AUTO
      : normalizeToolkitLanguage(preference) || DEFAULT_TOOLKIT_LANGUAGE;

  i18nState.preference = normalizedPreference;
  i18nState.detected = detectToolkitLanguageFromBrowser();
  i18nState.locale =
    normalizedPreference === TOOLKIT_LANGUAGE_AUTO ? i18nState.detected : normalizedPreference;

  if (persist) {
    saveLanguagePreference(normalizedPreference);
  }

  if (refresh) {
    refreshLocalizedUi();
  }
};

const initI18n = () => {
  setLanguagePreference(loadLanguagePreference(), {
    persist: false,
    refresh: false,
  });
};
