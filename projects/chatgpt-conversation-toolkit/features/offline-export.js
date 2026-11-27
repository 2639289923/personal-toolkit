/*
 * Opt-in, self-contained HTML export of messages and already available images.
 * Design references: https://github.com/bujue3709/GPT-Conversation-Toolkit/blob/bca00ba/docs/image-export.md
 * and https://github.com/thekester/chatgpt-export.
 */
const OFFLINE_IMAGE_LIMIT = 6 * 1024 * 1024;
const OFFLINE_TOTAL_LIMIT = 20 * 1024 * 1024;
const OFFLINE_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "image/bmp"]);
const escapeOfflineHtml = value => String(value ?? "").replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

const isOfflineImageSource = (source) => {
  if (/^data:image\/(?:png|jpeg|webp|gif|avif|bmp);base64,[a-z0-9+/=\r\n]+$/i.test(source)) return true;
  let url;
  try {
    url = new URL(source);
  } catch {
    return false;
  }
  if (url.protocol === "blob:") return url.origin === location.origin;
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const host = url.hostname;
  return ["chatgpt.com", "chat.openai.com", "oaistatic.com", "oaiusercontent.com"].includes(host) ||
    host.endsWith(".oaiusercontent.com") || host.endsWith(".oaistatic.com");
};

const readOfflineImage = async (source, remaining, signal) => {
  if (!isOfflineImageSource(source) || remaining <= 0) throw new Error("Unsupported image");
  if (source.startsWith("data:")) {
    const comma = source.indexOf(",");
    const size = Math.ceil((source.length - comma - 1) * 0.75);
    if (size > Math.min(OFFLINE_IMAGE_LIMIT, remaining)) throw new Error("Image too large");
    return { data: source, size };
  }

  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  const timeout = setTimeout(abort, 8500);
  let reader;
  try {
    const response = await fetch(source, {
      signal: controller.signal, credentials: "same-origin", redirect: "error",
      referrerPolicy: "no-referrer", cache: "force-cache",
    });
    if (response.status === 429 || response.headers.get("cf-mitigated") === "challenge") {
      throw Object.assign(new Error("Image host is throttled"), { stopHost: true });
    }
    const type = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const length = Number(response.headers.get("content-length"));
    const max = Math.min(OFFLINE_IMAGE_LIMIT, remaining);
    if (!response.ok || !response.body || !OFFLINE_IMAGE_TYPES.has(type) || length > max) {
      throw new Error("Image unavailable");
    }
    reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > max) throw new Error("Image too large");
      chunks.push(chunk.value);
    }
    const data = await new Promise((resolve, reject) => {
      const file = new FileReader();
      file.onload = () => resolve(file.result);
      file.onerror = () => reject(file.error);
      file.readAsDataURL(new Blob(chunks, { type }));
    });
    return { data, size };
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
    if (reader) await reader.cancel().catch(() => {});
  }
};

const listMessageImages = (node) => Array.from(node?.querySelectorAll("img") || [])
  .filter(image => !image.closest("button,pre,[aria-hidden=true],[hidden]"))
  .map(image => ({ source: image.currentSrc || image.src, alt: image.alt }))
  .filter(image => image.source);

const renderOfflineExport = ({ conversation, dialog, body, status, selectedNodes = null }) => {
  const nodes = selectedNodes || [
    ...state.collapsedNodes.map(({ node }) => node),
    ...getReadableMessageNodes({ includeFolded: true }),
  ];
  const entries = selectedNodes ? nodes.map(node => ({ node, role: detectRole(node) }))
    : mergeConversationHistory(nodes, { includeFolded: true });
  const images = readingElement("input");
  images.type = "checkbox";
  const label = readingElement("label", "", "chatgpt-toolkit-offline-option");
  label.append(images, document.createTextNode(t("reading.offlineImages")));
  const form = readingElement("form", "", "chatgpt-toolkit-offline-form");
  const download = readingElement("button", t("reading.offlineDownload"), "is-primary");
  download.type = "submit";
  const cancel = readingButton(t("reading.offlineCancel"), () => controller?.abort());
  cancel.hidden = true;
  download.disabled = entries.length === 0;
  form.append(label, download, cancel);
  body.append(readingElement("p", t("reading.offlineHelp"), "chatgpt-toolkit-reading-help"), form);
  if (entries.length === 0) status.textContent = t("status.exportEmpty");
  let controller = null;
  dialog.addEventListener("close", () => controller?.abort(), { once: true });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (controller || !entries.length) return;
    controller = new AbortController();
    const { signal } = controller;
    const resources = new Map();
    const blockedHosts = new Set();
    const elapsedDeadline = Date.now() + 30000;
    const prepared = entries.map(entry => ({
      role: entry.role,
      text: entry.text ?? (entry.node.innerText || entry.node.textContent).trim(),
      images: images.checked ? listMessageImages(entry.node) : [],
    })).filter(entry => entry.text || entry.images.length);

    form.querySelector("input").disabled = true;
    download.disabled = true;
    cancel.hidden = false;
    let bytes = 0;
    let missing = 0;
    let embedded = 0;
    status.textContent = t("reading.offlineProgress", { count: 0, missing: 0 });
    try {
      for (const entry of prepared) {
        for (const image of entry.images) {
          if (signal.aborted) return;
          const host = image.source.startsWith("https://") && isOfflineImageSource(image.source) ? new URL(image.source).hostname : "";
          if (!resources.has(image.source) && !blockedHosts.has(host) &&
              resources.size < 32 && bytes < OFFLINE_TOTAL_LIMIT && Date.now() < elapsedDeadline) {
            let result;
            try {
              result = await readOfflineImage(image.source, OFFLINE_TOTAL_LIMIT - bytes, signal);
              bytes += result.size;
            } catch (error) {
              if (error?.stopHost && host) blockedHosts.add(host);
              result = null;
            }
            resources.set(image.source, result);
          }
          image.data = resources.get(image.source)?.data || "";
          if (image.data) embedded += 1;
          else missing += 1;
          status.textContent = t("reading.offlineProgress", { count: embedded, missing });
        }
      }
      if (signal.aborted || !dialog.open || getConversationKey() !== conversation) return;
      if (!prepared.length) {
        status.textContent = t("status.exportEmpty");
        return;
      }
      const title = escapeOfflineHtml(document.title || t("export.heading"));
      const notes = selectedNodes ? t("reading.selectionNote")
        : getChatGPTTranscript() ? t(historyComplete ? "reading.historySnapshot" : "reading.offlinePartial") : "";
      const content = prepared.map(entry =>
        "<article><h2>" + escapeOfflineHtml(messageRoleLabel(entry.role)) + "</h2><div class=\"message\">" +
        escapeOfflineHtml(entry.text) + "</div>" + entry.images.map(image => image.data
          ? '<figure><img src="' + escapeOfflineHtml(image.data) + '" alt="' + escapeOfflineHtml(image.alt) + '"></figure>'
          : '<p class="note">' + escapeOfflineHtml(t("reading.offlineMissing") + (image.alt ? " · " + image.alt : "")) + "</p>"
        ).join("") + "</article>"
      ).join("");
      const html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">' +
        '<title>' + title + '</title><style>body{max-width:790px;margin:36px auto;padding:0 18px;font:16px/1.65 system-ui,sans-serif;color:#192439}' +
        'article{border-top:1px solid #d6deea;margin:20px 0;padding:8px 0}.message{white-space:pre-wrap;overflow-wrap:anywhere}h1{line-height:1.2}' +
        'h2{font-size:1em}img{max-width:100%;height:auto}figure{margin:12px 0}.note{color:#58667d}</style></head>' +
        '<body><h1>' + title + '</h1><p class="note">' + escapeOfflineHtml(notes) + '</p>' + content + '</body></html>';
      downloadToolkitFile(html, "html", "chatgpt-offline");
      status.textContent = t("reading.offlineReady", { count: prepared.length, images: embedded, missing });
    } finally {
      if (signal.aborted && dialog.open) status.textContent = t("reading.offlineCanceled");
      controller = null;
      form.querySelector("input").disabled = false;
      download.disabled = false;
      cancel.hidden = true;
    }
  });
};

