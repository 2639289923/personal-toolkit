importScripts("catalog.js");

const documentPath = "player.html";
let creatingPlayer;
let newestPlay = 0;

const hasPlayer = async () => {
  const url = chrome.runtime.getURL(documentPath);
  if (chrome.runtime.getContexts) {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT", "TAB"], documentUrls: [url] });
    return contexts.length > 0;
  }
  return (await clients.matchAll({ includeUncontrolled: true })).some(client => client.url === url);
};

const openMiniPlayer = async () => {
  if (!chrome.windows?.create) throw new Error("当前 Edge 版本暂无法启动播放器，请更新浏览器。");
  await chrome.windows.create({
    url: chrome.runtime.getURL("popup.html?mini=1"),
    type: "popup", focused: true, width: 356, height: 500,
  });
  for (let attempt = 0; attempt < 24; attempt += 1) {
    if (await hasPlayer()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("音乐小窗启动超时，请重新打开扩展。");
};

const ensurePlayer = async () => {
  if (creatingPlayer) return creatingPlayer;
  creatingPlayer = (async () => {
    if (await hasPlayer()) return;
    if (chrome.offscreen?.createDocument) {
      try {
        await chrome.offscreen.createDocument({
          url: documentPath, reasons: ["AUDIO_PLAYBACK"],
          justification: "Keep music playing when the toolbar popup is dismissed.",
        });
        return;
      } catch {
        if (await hasPlayer()) return;
      }
    }
    await openMiniPlayer();
  })();
  try {
    await creatingPlayer;
  } finally {
    creatingPlayer = null;
  }
};

const playerMessage = async (action, details = {}) => {
  const response = await chrome.runtime.sendMessage({ target: "player", action, ...details });
  if (response?.error) throw new Error(response.error);
  return response?.state ?? null;
};

const downloadName = (track) => {
  const stem = (track.title || "music").replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, 95).replace(/[. ]+$/, "") || "music";
  const safeStem = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem) ? "_" + stem : stem;
  return "随听/" + safeStem + "." + track.extension;
};

const route = async message => {
  switch (message.action) {
    case "search":
      return Catalog.search(message.query);
    case "status": {
      if (creatingPlayer) await creatingPlayer;
      if (!await hasPlayer()) return null;
      try {
        return await playerMessage("status");
      } catch {
        return null;
      }
    }
    case "play": {
      const request = ++newestPlay;
      const track = await Catalog.resolve(message.track);
      if (request !== newestPlay) return null;
      await ensurePlayer();
      if (request !== newestPlay) return null;
      return playerMessage("play", { track, volume: message.volume, start: message.start, resume: !!message.resume });
    }
    case "radio": {
      const request = ++newestPlay;
      const pool = Array.isArray(message.tracks) ? message.tracks.slice(0, 12) : [];
      const settled = await Promise.allSettled(pool.map(Catalog.resolve));
      const available = settled.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
      for (let i = available.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [available[i], available[j]] = [available[j], available[i]];
      }
      if (!available.length) throw new Error("推荐曲目暂时无法连接。");
      if (request !== newestPlay) return null;
      await ensurePlayer();
      if (request !== newestPlay) return null;
      return playerMessage("radio", { tracks: available, volume: message.volume });
    }
    case "radio-step":
    case "radio-stop":
    case "pause":
    case "seek":
    case "volume":
      if (!await hasPlayer()) return null;
      return playerMessage(message.action, { value: message.value });
    case "download": {
      const track = await Catalog.resolve(message.track);
      return chrome.downloads.download({ url: track.media, filename: downloadName(track), saveAs: true });
    }
    default:
      throw new Error("未知的播放器操作。");
  }
};

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.target !== "background") return false;
  route(message).then(value => respond({ value }), error => respond({ error: error.message || "操作失败。" }));
  return true;
});

