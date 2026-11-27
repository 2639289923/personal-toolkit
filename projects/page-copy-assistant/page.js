(() => {
  if (globalThis.pageCopyAssistant) return;

  let unlocked = false;
  const allowed = new Set((
    "a abbr article aside b blockquote br caption cite code dd del details div dl dt em figcaption figure footer " +
    "h1 h2 h3 h4 h5 h6 header hr i img kbd li main mark nav ol p pre q s samp section small span strong sub sup " +
    "table tbody td th thead tfoot tr u ul"
  ).split(" "));
  const ignored = new Set((
    "audio canvas embed input noscript object option script select source style svg template textarea video"
  ).split(" "));
  const block = new Set((
    "article aside blockquote caption dd details div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 " +
    "header hr li main nav ol p pre section table tbody thead tfoot tr ul"
  ).split(" "));
  const imageData = /^data:image\/(?:png|jpeg|gif|webp|avif|bmp);base64,[a-z0-9+/=\r\n]+$/i;
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

  const safeUrl = (value, base, image = false) => {
    if (!value) return "";
    if (image && value.length <= 1_000_000 && imageData.test(value)) return value;
    try {
      const url = new URL(value, base);
      return /^(https?):$/.test(url.protocol) && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  };

  const preserveSelection = event => event.stopImmediatePropagation();
  const preserveCopy = event => {
    const active = document.activeElement;
    if (active?.matches("input[type=password]")) return;
    if (event.type === "keydown" && (event.key.toLowerCase() !== "c" ||
        !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey)) return;
    event.stopImmediatePropagation();
  };

  const setUnlocked = (on) => {
    if (unlocked === on) return unlocked;
    const method = on ? "addEventListener" : "removeEventListener";
    window[method]("selectstart", preserveSelection, true);
    window[method]("contextmenu", preserveSelection, true);
    window[method]("copy", preserveCopy, true);
    window[method]("keydown", preserveCopy, true);
    unlocked = on;
    return unlocked;
  };

  const capture = (mode) => {
    const plain = [];
    const rich = [];
    let budget = 3_000_000;
    let visited = 0;
    let limited = false;
    let skippedFrames = 0;
    let images = 0;
    let selectionText;
    const append = (value, output) => {
      if (!value) return;
      if (value.length > budget) {
        limited = true;
        budget = 0;
        return;
      }
      budget -= value.length;
      output.push(value);
    };
    const separator = () => {
      if (plain.length && plain.at(-1) !== "\n") append("\n", plain);
    };

    const walk = (node, range = null, depth = 0) => {
      if (!budget || depth > 160 || ++visited > 65000) {
        limited = true;
        return;
      }
      if (range && !range.intersectsNode(node)) return;
      if (node.nodeType === Node.TEXT_NODE) {
        let text = node.nodeValue || "";
        if (range) {
          const start = node === range.startContainer ? range.startOffset : 0;
          const end = node === range.endContainer ? range.endOffset : text.length;
          text = text.slice(start, end);
        }
        if (!node.parentElement?.closest("pre") && !range) text = text.replace(/[ \t\n\r\f]+/g, " ");
        if (!text) return;
        const html = escape(text);
        if (text.length + html.length > budget) {
          const prefix = text.slice(0, Math.floor(budget / 7));
          append(prefix, plain);
          append(escape(prefix), rich);
          limited = true;
          budget = 0;
        } else {
          append(text, plain);
          append(html, rich);
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.localName;
      if (ignored.has(tag) || node.hidden) return;
      const style = node.ownerDocument.defaultView.getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" ||
          style.contentVisibility === "hidden") return;

      if (tag === "iframe" || tag === "frame") {
        const frameBody = node.contentDocument?.body;
        if (frameBody) {
          separator();
          walk(frameBody, null, depth + 1);
          separator();
        } else {
          skippedFrames += 1;
        }
        return;
      }

      const isBlock = block.has(tag) || ["block", "grid", "flex", "table", "list-item"].includes(style.display);
      if (isBlock || tag === "br") separator();
      const wrap = allowed.has(tag);
      if (tag === "img") {
        const src = safeUrl(node.currentSrc || node.getAttribute("src"), node.baseURI, true);
        if (src && src.length + 40 < budget) {
          append('<img src="' + escape(src) + '" alt="' + escape(node.alt) + '">', rich);
          images += 1;
        } else if (src) {
          limited = true;
        }
        if (node.alt) append(node.alt, plain);
        return;
      }
      if (tag === "br" || tag === "hr") {
        append("<" + tag + ">", rich);
        return;
      }

      if (wrap) {
        let attributes = "";
        if (tag === "a") {
          const href = safeUrl(node.getAttribute("href"), node.baseURI);
          if (href) attributes = ' href="' + escape(href) + '"';
        }
        for (const key of ["colspan", "rowspan", "start"]) {
          const value = node.getAttribute(key);
          if (/^\d{1,5}$/.test(value || "")) attributes += " " + key + '="' + value + '"';
        }
        append("<" + tag + attributes + ">", rich);
      }

      let children = node.shadowRoot?.childNodes || node.childNodes;
      if (tag === "details" && !node.open) children = Array.from(children).filter(child => child.localName === "summary");
      if (tag === "slot" && node.assignedNodes().length) children = node.assignedNodes();
      for (const child of children) {
        if (!budget || visited >= 65000) {
          limited = true;
          break;
        }
        walk(child, range, depth + 1);
      }
      if (wrap) rich.push("</" + tag + ">");
      if (isBlock) separator();
      else if (tag === "td" || tag === "th") append("\t", plain);
    };

    if (mode === "selection") {
      let context = document;
      while (context.activeElement?.matches("iframe,frame") && context.activeElement.contentDocument) {
        context = context.activeElement.contentDocument;
      }
      const active = context.activeElement;
      if (active?.matches("input[type=password]")) return { text: "", html: "", images: 0 };
      if (active && typeof active.selectionStart === "number" && typeof active.selectionEnd === "number" &&
          active.selectionEnd > active.selectionStart && typeof active.value === "string") {
        const text = active.value.slice(active.selectionStart, active.selectionEnd);
        return { text, html: "<div>" + escape(text) + "</div>", images: 0 };
      }
      const selection = context.getSelection();
      selectionText = selection?.toString();
      for (let index = 0; selection && index < selection.rangeCount; index += 1) {
        const range = selection.getRangeAt(index);
        if (!range.collapsed) {
          const node = range.commonAncestorContainer;
          walk(node.nodeType === Node.TEXT_NODE ? node.parentElement : node, range);
        }
      }
    } else if (document.body) {
      walk(document.body);
    }

    return {
      text: (!limited && selectionText) || plain.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim(),
      html: "<div>" + rich.join("") + "</div>",
      limited, skippedFrames, images,
    };
  };

  globalThis.pageCopyAssistant = { capture, setUnlocked, isUnlocked: () => unlocked };
})();

