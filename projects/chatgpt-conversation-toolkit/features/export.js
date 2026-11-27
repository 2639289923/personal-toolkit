/*
 * ChatGPT Conversation Toolkit - Conversation export
 */
const renderMarkdownMessage = (node) => {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (!(node instanceof HTMLElement) || node.matches("button, [hidden], [aria-hidden='true']")) return "";

  if (node.matches("pre")) {
    const code = (node.querySelector("code") || node).textContent.trimEnd();
    const runs = code.match(/`+/g) || [];
    const fence = "`".repeat(Math.max(3, ...runs.map(run => run.length + 1)));
    return "\n\n" + fence + "\n" + code + "\n" + fence + "\n\n";
  }

  const content = Array.from(node.childNodes, renderMarkdownMessage).join("");
  if (node.matches("h1, h2, h3, h4, h5, h6")) {
    return "\n\n" + "#".repeat(Number(node.tagName[1])) + " " + content.trim() + "\n\n";
  }
  if (node.matches("li")) {
    const marker = node.parentElement?.matches("ol") ? "1. " : "- ";
    return "\n" + marker + content.trim().replaceAll("\n", "\n  ");
  }
  if (node.matches("blockquote")) {
    return "\n\n" + content.trim().split("\n").map(line => "> " + line).join("\n") + "\n\n";
  }
  if (node.matches("strong, b") && content.trim()) return "**" + content.trim() + "**";
  if (node.matches("em, i") && content.trim()) return "*" + content.trim() + "*";
  if (node.matches("a[href]") && /^https?:/i.test(node.href) && content.trim()) {
    const label = content.trim().replace(/[\[\]\\]/g, "\\$&");
    return "[" + label + "](<" + node.href + ">)";
  }
  if (node.matches("br")) return "\n";
  if (node.matches("p")) return content.trim() + "\n\n";
  if (node.matches("div, ul, ol, table, tr")) return content + "\n";
  if (node.matches("td, th")) return content + "  ";
  return content;
};

const exportMessages = (format = "json", selectedNodes = null) => {
  ensureConversationState();
  const transcript = getChatGPTTranscript();
  const nodes = selectedNodes || [...state.collapsedNodes.map(({ node }) => node), ...getReadableMessageNodes({ includeFolded: true })];
  const indexed = transcript && !selectedNodes && historyMessages.size > 0;
  const entries = indexed ? mergeConversationHistory(nodes, { includeFolded: true })
    : nodes.map(node => ({ node, role: detectRole(node) }));
  const messages = transcript
    ? entries.map(entry => ({ role: entry.role, text: entry.text ?? (entry.node.innerText || entry.node.textContent).trim() }))
      .filter(({ text }) => text)
      .map((message, index) => ({ index: index + 1, ...message }))
    : buildMessagePayload(nodes);

  if (!messages.length) {
    updateStatusByKey("status.exportEmpty", "info");
    return;
  }

  const exportedAt = new Date().toISOString();
  const payload = {
    exportedAt,
    url: window.location.href,
    messageCount: messages.length,
    messages,
  };
  if (transcript) payload.scope = indexed ? (historyComplete ? "indexed" : "partially-indexed") : "mounted";

  const markdown = format === "markdown";
  let content;
  if (markdown) {
    const sections = entries.map(({ node, role, markdown }) => {
      if (!node) return "## " + messageRoleLabel(role) + "\n\n" + markdown;
      const body = node.matches("[data-message-author-role]")
        ? [node]
        : Array.from(node.querySelectorAll("[data-message-author-role]"));
      const text = (body.length ? body : [node]).map(renderMarkdownMessage).join("\n\n").trim();
      return text && "## " + t("export.role." + (["user", "assistant"].includes(detectRole(node)) ? detectRole(node) : "unknown")) + "\n\n" + text;
    }).filter(Boolean);
    const note = selectedNodes ? "reading.selectionNote" : indexed ?
      (historyComplete ? "reading.historySnapshot" : "reading.offlinePartial") : "export.mountedNote";
    const scope = selectedNodes || transcript ? "\n\n" + t(note) : "";
    content = "# " + t("export.heading") + scope + "\n\n" + sections.join("\n\n") + "\n";
  } else {
    content = JSON.stringify(payload, null, 2);
  }

  downloadToolkitFile(content, markdown ? "md" : "json", "chatgpt-session", exportedAt);

  const statusKey = selectedNodes ? "reading.selectedExported" : indexed ? "status.exportIndexed" :
    transcript ? "status.exportLoaded" : "status.exportStarted";
  updateStatusByKey(statusKey, "success", { count: messages.length });
};

const downloadToolkitFile = (content, extension, prefix, date = new Date().toISOString()) => {
  const types = { json: "application/json", md: "text/markdown;charset=utf-8", html: "text/html;charset=utf-8" };
  const blob = new Blob([content], { type: types[extension] });
  const link = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = prefix + "-" + date.replace(/[:.]/g, "-") + "." + extension;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
};
