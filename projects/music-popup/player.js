const audio = document.querySelector("audio");
const storageKey = "open-music-playback";
let track = null;
let lastWrite = 0;
let errorText = "";
let pendingStart = 0;
let playNumber = 0;
let radioQueue = [];
let radioIndex = -1;
let radioVersion = 0;
let changingRadio = false;

const state = () => ({
  track, time: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
  duration: Number.isFinite(audio.duration) ? audio.duration : 0,
  playing: !audio.paused && !audio.ended && !audio.error,
  volume: audio.volume, error: errorText, radio: radioQueue.length > 0, radioLength: radioQueue.length,
});

const save = (force = false) => {
  if (!track || !force && Date.now() - lastWrite < 2500) return;
  lastWrite = Date.now();
  try {
    localStorage.setItem(storageKey, JSON.stringify({
      ...state(), playing: false, error: "", radioQueue, radioIndex,
    }));
  } catch {}
};

audio.addEventListener("loadedmetadata", () => {
  if (pendingStart > 0 && Number.isFinite(audio.duration) && pendingStart < audio.duration - 0.3) {
    audio.currentTime = pendingStart;
  }
  pendingStart = 0;
  save(true);
});
audio.addEventListener("timeupdate", () => save());
audio.addEventListener("pause", () => save(true));
audio.addEventListener("ended", () => {
  save(true);
  if (radioQueue.length) void stepRadio(1);
});
audio.addEventListener("error", () => {
  errorText = "来源没有提供可播放的音频。可换一首或查看来源。";
  save(true);
  if (radioQueue.length && !changingRadio) void stepRadio(1);
});
window.addEventListener("pagehide", () => save(true));

const setVolume = value => {
  const next = Number(value);
  if (Number.isFinite(next)) audio.volume = Math.max(0, Math.min(1, next));
};

const syncSystemControls = () => {
  if (!navigator.mediaSession || typeof MediaMetadata !== "function" || !track) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist || track.provider });
  navigator.mediaSession.setActionHandler("pause", () => audio.pause());
  navigator.mediaSession.setActionHandler("play", () => { void playCurrent().catch(() => {}); });
};

const playCurrent = async (timeoutMs = 15000) => {
  let timeout;
  const attempt = ++playNumber;
  try {
    await Promise.race([
      audio.play(),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error("连接音频超时。")), timeoutMs); }),
    ]);
  } catch (error) {
    if (attempt === playNumber) {
      audio.pause();
      errorText ||= error.name === "NotAllowedError" ? "Edge 拒绝了自动播放，点一次播放重试。" :
        "暂时无法播放这首歌，可换一首或查看来源。";
      throw new Error(errorText);
    }
  } finally {
    clearTimeout(timeout);
  }
};

const loadTrack = async (next, start = 0, timeoutMs) => {
  if (!next?.media || !/^https:\/\//.test(next.media)) throw new Error("音频链接无效。");
  errorText = "";
  if (track?.id !== next.id || audio.src !== next.media || audio.error) {
    audio.pause();
    track = next;
    pendingStart = Math.max(0, Number(start) || 0);
    audio.src = next.media;
  } else if (audio.ended) {
    audio.currentTime = 0;
  }
  syncSystemControls();
  await playCurrent(timeoutMs);
  save(true);
};

const changeRadioQueue = (queue = [], index = -1) => {
  radioVersion += 1;
  radioQueue = queue;
  radioIndex = index;
  changingRadio = false;
};

const stepRadio = async step => {
  if (!radioQueue.length || changingRadio) return state();
  const version = radioVersion;
  changingRadio = true;
  try {
    for (let attempts = 0; attempts < Math.min(4, radioQueue.length); attempts += 1) {
      if (version !== radioVersion) return state();
      radioIndex = (radioIndex + step + radioQueue.length) % radioQueue.length;
      try {
        await loadTrack(radioQueue[radioIndex], 0, 6500);
        return state();
      } catch {
        if (version !== radioVersion) return state();
      }
    }
    errorText = "推荐曲目暂时无法播放。请稍后重试或手动选曲。";
    changeRadioQueue();
    save(true);
  } finally {
    if (version === radioVersion) changingRadio = false;
  }
  return state();
};

const handle = async message => {
  if (message.action === "radio") {
    changeRadioQueue(message.tracks);
    setVolume(message.volume);
    return stepRadio(1);
  } else if (message.action === "radio-step") {
    return stepRadio(message.value < 0 ? -1 : 1);
  } else if (message.action === "radio-stop") {
    changeRadioQueue();
    save(true);
  } else if (message.action === "play") {
    if (!message.resume) changeRadioQueue();
    if (message.resume && !track) {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
        if (saved?.track?.id === message.track?.id && saved.radio && Array.isArray(saved.radioQueue)) {
          changeRadioQueue(saved.radioQueue, saved.radioIndex);
        }
      } catch {}
    }
    setVolume(message.volume);
    await loadTrack(message.track, message.start);
  } else if (message.action === "pause") {
    ++playNumber;
    if (changingRadio) {
      radioVersion += 1;
      changingRadio = false;
    }
    audio.pause();
    save(true);
  } else if (message.action === "seek" && Number.isFinite(audio.duration)) {
    audio.currentTime = Math.max(0, Math.min(audio.duration, Number(message.value) || 0));
    save(true);
  } else if (message.action === "volume") {
    setVolume(message.value);
    save(true);
  }
  return state();
};

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.target !== "player") return false;
  handle(message).then(state => respond({ state }), error => respond({ error: error.message || "播放失败。" }));
  return true;
});

