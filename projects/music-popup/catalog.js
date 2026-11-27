/* Catalogs with public search endpoints and explicit per-track availability. */
const Catalog = (() => {
  const hosts = { commons: "维基共享资源", archive: "Internet Archive" };
  const audioExtension = /\.(mp3|ogg|oga|opus|wav|flac|m4a|aac|webm)$/i;
  const text = (value) => String(Array.isArray(value) ? value[0] || "" : value || "")
    .replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#(?:39|x27);/gi, "'").replace(/\s+/g, " ").trim();
  const address = (value, allowedHosts) => {
    try {
      const url = new URL(value);
      if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password && allowedHosts.includes(url.hostname)) {
        url.protocol = "https:";
        return url;
      }
    } catch {}
    return null;
  };

  const licenseFromUrl = (value, label = "") => {
    const name = text(label);
    const url = address(Array.isArray(value) ? value[0] : value, ["creativecommons.org", "www.creativecommons.org"]);
    if (!url) {
      return /^public domain$/i.test(name) ? {
        name: "公有领域", url: "https://creativecommons.org/publicdomain/mark/1.0/",
      } : null;
    }
    const path = url.pathname.toLowerCase();
    if (/^\/publicdomain\/(?:mark|zero)\//.test(path) || /^\/licenses\/publicdomain\/?$/.test(path)) {
      return { name: path.includes("/zero/") ? "CC0" : "公有领域", url: url.href };
    }
    const by = path.match(/^\/licenses\/(by|by-sa|by-nd|by-nc|by-nc-sa|by-nc-nd)\/(\d+\.\d+)(?:\/|$)/);
    return by ? { name: "CC " + by[1].toUpperCase().replaceAll("-", " ") + " " + by[2], url: url.href } : null;
  };

  const getJson = async (url, headers = {}) => {
    const response = await fetch(url, {
      headers, signal: AbortSignal.timeout(10000), credentials: "omit", referrerPolicy: "no-referrer",
    });
    if (response.status === 429) throw new Error("曲库请求太频繁，请稍后再试。");
    if (!response.ok) throw new Error("曲库暂时不可用。");
    return response.json();
  };

  const searchCommons = async (query) => {
    const url = new URL("https://commons.wikimedia.org/w/api.php");
    url.search = new URLSearchParams({
      action: "query", generator: "search", gsrnamespace: "6", gsrlimit: "10",
      gsrsearch: "filetype:audio " + query, prop: "imageinfo", iiprop: "url|mime|mediatype|extmetadata",
      iiextmetadatafilter: "LicenseShortName|LicenseUrl|Artist", format: "json", formatversion: "2", origin: "*",
    });
    const data = await getJson(url, { "Api-User-Agent": "OpenMusicPopup/1.0 (Edge; user-initiated music lookup)" });
    if (data.error) throw new Error("维基曲库查询失败。");
    return (data.query?.pages || []).sort((a, b) => a.index - b.index).flatMap(page => {
      const info = page.imageinfo?.[0];
      const metadata = info?.extmetadata;
      const media = address(info?.url, ["upload.wikimedia.org"]);
      const original = address(info?.descriptionurl, ["commons.wikimedia.org"]);
      const license = licenseFromUrl(metadata?.LicenseUrl?.value, metadata?.LicenseShortName?.value);
      if (!media || !original || !license || !(info.mediatype === "AUDIO" || info.mime?.startsWith("audio/")) ||
          !audioExtension.test(media.pathname)) return [];
      return [{
        id: "commons:" + page.pageid, source: "commons", provider: hosts.commons,
        title: text(page.title).replace(/^File:/i, "").replace(audioExtension, "").replaceAll("_", " "),
        artist: text(metadata?.Artist?.value), page: original.href, license,
        media: media.href, extension: media.pathname.match(audioExtension)[1].toLowerCase(),
      }];
    });
  };

  const searchArchive = async (query) => {
    const words = query.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
    if (!words) return [];
    const url = new URL("https://archive.org/advancedsearch.php");
    url.search = new URLSearchParams([
      ["q", 'title:("' + words + '") AND mediatype:audio AND collection:audio_music AND licenseurl:(*creativecommons.org*)'],
      ["fl[]", "identifier"], ["fl[]", "title"], ["fl[]", "creator"], ["fl[]", "licenseurl"],
      ["rows", "10"], ["output", "json"],
    ]);
    const data = await getJson(url);
    if (!data.response) throw new Error("Internet Archive 查询失败。");
    return (data.response.docs || []).flatMap(item => {
      const license = licenseFromUrl(item.licenseurl);
      if (!license || !/^[a-z0-9][a-z0-9._-]{0,150}$/i.test(item.identifier || "")) return [];
      return [{
        id: "archive:" + item.identifier, identifier: item.identifier, source: "archive", provider: hosts.archive,
        title: text(item.title), artist: text(item.creator), license,
        page: "https://archive.org/details/" + encodeURIComponent(item.identifier),
      }];
    });
  };

  const search = async (query) => {
    const phrase = typeof query === "string" ? query.trim().slice(0, 80) : "";
    if (!phrase) throw new Error("请输入歌名、作者或关键词。");
    const [commons, archive] = await Promise.allSettled([searchCommons(phrase), searchArchive(phrase)]);
    const streams = [commons, archive].map(result => result.status === "fulfilled" ? result.value : []);
    const tracks = [];
    for (let i = 0; i < Math.max(...streams.map(items => items.length)); i++) {
      for (const items of streams) if (items[i]) tracks.push(items[i]);
    }
    return { tracks, unavailable: [commons, archive].filter(result => result.status === "rejected").length };
  };

  const resolvedArchive = new Map();
  const isRestricted = value => value === true || /^(true|1|yes)$/i.test(String(value ?? ""));
  const resolveArchive = async (track) => {
    const id = track.identifier;
    if (!/^[a-z0-9][a-z0-9._-]{0,150}$/i.test(id || "")) throw new Error("曲目链接无效。");
    const previous = resolvedArchive.get(id);
    if (previous && Date.now() - previous.at < 5 * 60 * 1000) return previous.track;
    const metadata = await getJson("https://archive.org/metadata/" + encodeURIComponent(id));
    const license = licenseFromUrl(metadata.metadata?.licenseurl);
    if (!license || isRestricted(metadata.metadata?.["access-restricted-item"]) ||
        isRestricted(metadata.metadata?.noindex) || isRestricted(metadata.is_dark)) {
      throw new Error("来源未开放该曲目的音频文件。");
    }

    const candidates = (metadata.files || []).filter(file => {
      const name = file.name || "";
      return audioExtension.test(name) && !isRestricted(file.private) &&
        name.split("/").every(part => part && part !== "." && part !== "..");
    });
    candidates.sort((a, b) => scoreAudio(b) - scoreAudio(a));
    const file = candidates[0];
    if (!file) throw new Error("这条记录没有可播放的开放音频文件。");
    const media = "https://archive.org/download/" + encodeURIComponent(id) + "/" +
      file.name.split("/").map(encodeURIComponent).join("/");
    const result = { ...track, media, extension: file.name.match(audioExtension)[1].toLowerCase(), license };
    if (resolvedArchive.size >= 30) resolvedArchive.delete(resolvedArchive.keys().next().value);
    resolvedArchive.set(id, { at: Date.now(), track: result });
    return result;
  };

  const scoreAudio = file => (file.source === "original" ? 5 : 0) +
    (/\.mp3$/i.test(file.name) ? 4 : /\.m4a$/i.test(file.name) ? 3 : /\.ogg$/i.test(file.name) ? 2 : 1);

  const resolve = async (track) => {
    if (track?.source === "archive") return resolveArchive(track);
    if (track?.source === "commons" && licenseFromUrl(track.license?.url)) {
      const url = address(track.media, ["upload.wikimedia.org"]);
      if (url && audioExtension.test(url.pathname)) return { ...track, media: url.href };
    }
    throw new Error("找不到来源授权的音频链接。");
  };

  return { search, resolve, getJson };
})();

