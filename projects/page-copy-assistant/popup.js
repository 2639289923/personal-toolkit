const controls = {
  page: document.getElementById("page"),
  selection: document.getElementById("selection"),
  unlock: document.getElementById("unlock"),
  plain: document.getElementById("plain"),
  status: document.getElementById("status"),
};
let tabId;
let unlocked = false;

const status = (message, tone = "info") => {
  controls.status.textContent = message;
  controls.status.dataset.tone = tone;
  controls.status.hidden = !message;
};

const refresh = (busy = false) => {
  for (const key of ["page", "selection", "unlock"]) controls[key].disabled = busy || tabId === undefined;
  controls.unlock.setAttribute("aria-pressed", String(unlocked));
  controls.unlock.textContent = unlocked ? "关闭恢复选中与复制" : "恢复网页选中与复制";
};

const runInPage = async (operation, value) => {
  const [result] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (method, arg) => globalThis.pageCopyAssistant[method](arg),
    args: [operation, value ?? null],
  });
  return result.result;
};

const writeClipboard = async (snapshot, plainOnly) => {
  if (!plainOnly && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        "text/plain": new Blob([snapshot.text], { type: "text/plain" }),
        "text/html": new Blob([snapshot.html], { type: "text/html" }),
      })]);
      return false;
    } catch {
      if (!snapshot.text) throw new Error("Clipboard refused formatted content");
    }
  }
  await navigator.clipboard.writeText(snapshot.text);
  return !plainOnly;
};

const copy = async (mode) => {
  refresh(true);
  status("正在读取网页…");
  try {
    const snapshot = await runInPage("capture", mode);
    const plainOnly = controls.plain.checked;
    if (!snapshot.text && (!snapshot.images || plainOnly)) {
      status(mode === "selection" ? "请先在网页中选中文字，再打开扩展。" : "当前网页没有可复制的文字。", "error");
      return;
    }
    const usedFallback = await writeClipboard(snapshot, plainOnly);
    const message = [usedFallback ? "已复制纯文字。" : "已复制到剪贴板。"];
    if (snapshot.skippedFrames) message.push("部分嵌入页面不可读取。");
    if (snapshot.limited) message.push("页面过大，已复制可处理的部分。");
    status(message.join(""));
  } catch {
    status("复制失败。请确认页面仍然打开，并检查 Edge 是否允许写入剪贴板。", "error");
  } finally {
    refresh();
  }
};

const toggleUnlock = async () => {
  refresh(true);
  const injection = { target: { tabId }, files: ["unlock.css"], origin: "USER" };
  try {
    if (unlocked) {
      await chrome.scripting.removeCSS(injection);
      unlocked = await runInPage("setUnlocked", false);
    } else {
      await chrome.scripting.insertCSS(injection);
      try {
        unlocked = await runInPage("setUnlocked", true);
      } catch (error) {
        await chrome.scripting.removeCSS(injection).catch(() => {});
        throw error;
      }
    }
    status(unlocked ? "已为当前页面恢复选中与复制。" : "已恢复该网页的原始设置。");
  } catch {
    status("无法调整当前网页的选中设置。", "error");
  } finally {
    refresh();
  }
};

controls.page.addEventListener("click", () => void copy("page"));
controls.selection.addEventListener("click", () => void copy("selection"));
controls.unlock.addEventListener("click", () => void toggleUnlock());

(async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!Number.isInteger(tab?.id) || !/^https?:\/\//i.test(tab.url || "")) {
      status("请在普通网页中打开扩展。", "error");
      return;
    }
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["page.js"] });
    tabId = tab.id;
    unlocked = await runInPage("isUnlocked");
  } catch {
    tabId = undefined;
    status("Edge 限制了对此页面的访问。", "error");
  } finally {
    refresh();
  }
})();

