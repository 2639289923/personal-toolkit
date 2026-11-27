const get = id => document.getElementById(id);
if (new URLSearchParams(location.search).get("mini") === "1") {
  const frame = document.createElement("iframe");
  frame.src = chrome.runtime.getURL("player.html");
  frame.setAttribute("allow", "autoplay");
  frame.title = "随听音频";
  frame.hidden = true;
  document.body.append(frame);
}
const storage = {
  playback: "open-music-playback",
  volume: "open-music-volume",
  results: "open-music-results",
};
const read = key => {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
};
const send = async (action, details = {}) => {
  const result = await chrome.runtime.sendMessage({ target: "background", action, ...details });
  if (!result || result.error) throw new Error(result?.error || "播放器暂时未响应。");
  return result.value;
};
const show = (message, error = false) => {
  const status = get("status");
  status.textContent = message;
  status.hidden = !message;
  status.dataset.error = String(error);
};
const clock = seconds => {
  const n = Math.max(0, Math.floor(Number(seconds) || 0));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
};
const trustedLink = (value, hosts) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && hosts.includes(url.hostname) ? url.href : "";
  } catch {
    return "";
  }
};

const cached = read(storage.results);
let tracks = Array.isArray(cached?.tracks) && cached.tracks.length ? cached.tracks : starterTracks;
let phrase = tracks === starterTracks ? "" : String(cached.query || "");
let state = read(storage.playback);
let playerBusy = false;
let searchNumber = 0;
let seeking = false;
let lastMediaError = "";
let statusRequest = false;
const rows = new Map();
let selectedRow = null;
const volume = get("volume");
const configuredVolume = read(storage.volume);
if (Number.isFinite(configuredVolume)) volume.value = String(Math.min(100, Math.max(0, configuredVolume)));

const drawPlayer = () => {
  const track = state?.track;
  const timing = state?.duration || 0;
  get("title").textContent = track?.title || "选择一首歌";
  get("artist").textContent = track ? [track.artist, track.provider].filter(Boolean).join(" · ") : "点击下方曲目开始播放";
  get("elapsed").textContent = clock(state?.time);
  get("duration").textContent = clock(timing);
  const scrub = get("seek");
  scrub.disabled = !timing || playerBusy;
  scrub.max = String(Math.max(1, timing));
  if (!seeking) scrub.value = String(state?.time || 0);

  const play = get("play");
  const action = state?.playing ? "暂停" : "播放";
  play.textContent = state?.playing ? "Ⅱ" : "▶";
  play.title = action;
  play.setAttribute("aria-label", action);
  play.disabled = playerBusy || (!track && !tracks.length);
  for (const id of ["prev", "next"]) get(id).disabled = playerBusy || (state?.radio ? state.radioLength < 2 : tracks.length < 2);
  const radio = get("radio");
  radio.textContent = state?.radio ? "⤨ 随机听中" : "⤨ 随机听";
  radio.setAttribute("aria-pressed", String(!!state?.radio));
  radio.disabled = playerBusy;
  get("save-current").disabled = !track?.license;

  const row = rows.get(track?.id);
  if (row !== selectedRow) {
    selectedRow?.classList.remove("is-current");
    selectedRow?.querySelector(".play-track")?.removeAttribute("aria-current");
    row?.classList.add("is-current");
    row?.querySelector(".play-track")?.setAttribute("aria-current", "true");
    selectedRow = row;
  }
};

const accept = next => {
  if (next) {
    state = next;
    if (state.error && state.error !== lastMediaError) show(state.error, true);
    lastMediaError = state.error || "";
  } else if (state?.playing) {
    state = read(storage.playback) || { ...state, playing: false };
  }
  drawPlayer();
};

const checkPlayer = async () => {
  if (playerBusy || statusRequest) return;
  statusRequest = true;
  try {
    const next = await send("status");
    if (!playerBusy) accept(next);
  } catch {
    if (!playerBusy) accept(null);
  } finally {
    statusRequest = false;
  }
};

const playTrack = async (track, resume = false) => {
  if (!track || playerBusy) return;
  const start = resume && state?.track?.id === track.id ? state.time || 0 : 0;
  playerBusy = true;
  lastMediaError = "";
  drawPlayer();
  show("正在连接音频…");
  try {
    const next = await send("play", { track, volume: Number(volume.value) / 100, start, resume });
    accept(next);
    if (!next?.error) show("");
  } catch (error) {
    show(error.message, true);
  } finally {
    playerBusy = false;
    drawPlayer();
  }
};

const toggle = async () => {
  if (playerBusy) return;
  if (!state?.playing) {
    return playTrack(state?.track || tracks[0], true);
  }
  playerBusy = true;
  drawPlayer();
  try {
    accept(await send("pause"));
  } catch (error) {
    show(error.message, true);
  } finally {
    playerBusy = false;
    drawPlayer();
  }
};

const download = async (track, button) => {
  if (!track?.license || button.disabled) return;
  button.disabled = true;
  show("正在准备下载…");
  try {
    await send("download", { track });
    show("已交给 Edge 下载管理器。");
  } catch (error) {
    show(/cancel/i.test(error.message) ? "已取消下载。" : error.message, !/cancel/i.test(error.message));
  } finally {
    button.disabled = false;
  }
};

const link = (label, url) => {
  if (!url) return document.createTextNode(label);
  const element = document.createElement("a");
  element.textContent = label;
  element.href = url;
  element.target = "_blank";
  element.rel = "noopener noreferrer";
  return element;
};

const drawList = () => {
  rows.clear();
  selectedRow = null;
  const list = get("tracks");
  list.replaceChildren();
  get("list-label").textContent = phrase ? "搜索结果 · " + tracks.length + " 首" : "推荐曲目";
  get("recommend").hidden = !phrase;
  for (const track of tracks) {
    const row = document.createElement("li");
    const group = document.createElement("div");
    const pick = document.createElement("button");
    pick.type = "button";
    pick.className = "play-track";
    pick.setAttribute("aria-label", "播放 " + track.title);
    const label = document.createElement("strong");
    label.textContent = track.title;
    label.title = [track.title, track.artist].filter(Boolean).join(" · ");
    pick.append(label);
    pick.addEventListener("click", () => void playTrack(track));
    const details = document.createElement("div");
    details.className = "track-links";
    details.append(
      link(track.provider, trustedLink(track.page, ["commons.wikimedia.org", "archive.org"])),
      link(track.license.name, trustedLink(track.license.url, ["creativecommons.org", "www.creativecommons.org"])),
    );
    group.append(pick, details);
    const save = document.createElement("button");
    save.type = "button";
    save.className = "track-download";
    save.textContent = "下载";
    save.setAttribute("aria-label", "下载 " + track.title);
    save.disabled = !track.license;
    save.addEventListener("click", () => void download(track, save));
    row.append(group, save);
    rows.set(track.id, row);
    list.append(row);
  }
  drawPlayer();
};

const controlRadio = async (action, details = {}) => {
  if (playerBusy) return;
  playerBusy = true;
  drawPlayer();
  if (action === "radio") show("正在准备随机推荐…");
  try {
    const next = await send(action, details);
    if (next) accept(next);
    else if (state?.radio) {
      state = { ...state, radio: false, radioQueue: [], radioLength: 0 };
      write(storage.playback, state);
    }
    show(next?.error || "", !!next?.error);
  } catch (error) {
    show(error.message, true);
  } finally {
    playerBusy = false;
    drawPlayer();
  }
};

const navigate = step => {
  if (state?.radio) {
    void controlRadio("radio-step", { value: step });
    return;
  }
  if (!tracks.length || playerBusy) return;
  const index = tracks.findIndex(track => track.id === state?.track?.id);
  const next = index < 0 ? (step < 0 ? tracks.length - 1 : 0) : (index + step + tracks.length) % tracks.length;
  void playTrack(tracks[next]);
};

get("play").addEventListener("click", () => void toggle());
get("radio").addEventListener("click", () => void (state?.radio
  ? controlRadio("radio-stop")
  : controlRadio("radio", { tracks: starterTracks, volume: Number(volume.value) / 100 })));
get("prev").addEventListener("click", () => navigate(-1));
get("next").addEventListener("click", () => navigate(1));
get("save-current").addEventListener("click", event => void download(state?.track, event.currentTarget));
get("seek").addEventListener("pointerdown", () => { seeking = true; });
get("seek").addEventListener("pointercancel", () => { seeking = false; });
get("seek").addEventListener("pointerup", () => { seeking = false; });
get("seek").addEventListener("change", async event => {
  seeking = false;
  try {
    const value = Number(event.currentTarget.value);
    const next = await send("seek", { value });
    if (next) accept(next);
    else if (state?.track) {
      state = { ...state, time: value };
      write(storage.playback, state);
      drawPlayer();
    }
  } catch (error) { show(error.message, true); }
});
volume.addEventListener("change", async () => {
  const value = Number(volume.value);
  write(storage.volume, value);
  try { accept(await send("volume", { value: value / 100 })); }
  catch (error) { show(error.message, true); }
});

get("search-form").addEventListener("submit", async event => {
  event.preventDefault();
  const query = get("query").value.trim();
  if (!query) return;
  const thisSearch = ++searchNumber;
  get("search").disabled = true;
  show("正在搜索开放曲库…");
  try {
    const result = await send("search", { query });
    if (thisSearch !== searchNumber) return;
    tracks = result.tracks;
    phrase = query;
    if (tracks.length) write(storage.results, { query, tracks });
    drawList();
    if (!tracks.length) {
      show(result.unavailable === 2 ? "曲库暂时连不上，请稍后再试。" : "没有找到开放曲目。试试英文歌名、曲风或作者。", true);
    } else {
      show(result.unavailable ? "已显示可访问来源的结果。" : "");
    }
  } catch (error) {
    if (thisSearch === searchNumber) show(error.message, true);
  } finally {
    if (thisSearch === searchNumber) get("search").disabled = false;
  }
});

get("recommend").addEventListener("click", () => {
  searchNumber++;
  get("search").disabled = false;
  get("query").value = "";
  tracks = starterTracks;
  phrase = "";
  write(storage.results, null);
  drawList();
  show("");
});

get("query").value = phrase;
drawList();
void checkPlayer();
setInterval(checkPlayer, 720);

