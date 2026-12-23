/* STARPOP core helpers — shared by the browser app and Node unit tests. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.StarpopCore = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const RARITIES = ["N", "R", "SR", "SSR"];
  const RARITY_ORDER = { N: 0, R: 1, SR: 2, SSR: 3 };
  const RARITY_ODDS = { N: 70, R: 20, SR: 8, SSR: 2 };
  const MAX_POOL = 500;
  const MAX_HISTORY = 60;

  function cleanText(value) {
    return String(value ?? "")
      .replace(/<[^>]*>/g, "")
      .replace(/&#038;|&amp;/g, "&")
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&nbsp;/g, " ")
      .trim();
  }

  function safeHttpUrl(value) {
    if (typeof value !== "string" || !value.trim()) return "";
    try {
      const url = new URL(value.trim());
      if (url.protocol === "http:") url.protocol = "https:";
      return url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  }

  function safeImage(value) {
    return safeHttpUrl(value);
  }

  function normalizeItem(record) {
    if (!record || typeof record !== "object") return null;
    const sizes = (record.media_details && record.media_details.sizes) || {};
    const embedded =
      (record._embedded &&
        record._embedded["wp:featuredmedia"] &&
        record._embedded["wp:featuredmedia"][0]) ||
      {};
    const large =
      embedded.media_details &&
      embedded.media_details.sizes &&
      embedded.media_details.sizes.large &&
      embedded.media_details.sizes.large.source_url;
    const candidates = [
      record.image,
      record.source_url,
      ...Object.values(sizes).map((size) => size && size.source_url),
      embedded.source_url,
      large,
      record.jetpack_featured_media_url,
      record.guid && record.guid.rendered
    ];
    const image = candidates.map(safeImage).find(Boolean);
    if (!image) return null;

    const rawTitle =
      record.title && typeof record.title === "object"
        ? record.title.rendered
        : record.title || record.name;
    const title = cleanText(rawTitle) || cleanText(record.alt_text) || "K-pop Photocard";
    const alt = cleanText(record.alt_text) || cleanText(record.alt) || title;
    const source =
      safeHttpUrl(record.source) || safeHttpUrl(record.link) || "https://dbkpop.com/";
    const date = typeof record.date === "string" ? record.date : "";
    const id = String(record.id !== undefined && record.id !== null ? record.id : image);

    return { id, image, title, alt, source, date };
  }

  function sanitizePool(value, limit) {
    const max = Number.isFinite(limit) && limit > 0 ? limit : MAX_POOL;
    const map = new Map();
    if (!Array.isArray(value)) return [];
    for (const item of value) {
      const normalized = normalizeItem(item);
      if (normalized && !map.has(normalized.id)) map.set(normalized.id, normalized);
      if (map.size >= max) break;
    }
    return Array.from(map.values());
  }

  function sanitizeCollection(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of value) {
      const base = normalizeItem(raw);
      if (!base || seen.has(base.id)) continue;
      seen.add(base.id);
      const rarity = RARITY_ORDER[raw.rarity] !== undefined ? raw.rarity : "N";
      const count = Math.max(1, Math.floor(Number(raw.count) || 1));
      const lastPulled = Number(raw.lastPulled) || 0;
      const firstPulled = Number(raw.firstPulled) || lastPulled;
      out.push({ ...base, rarity, count, firstPulled, lastPulled });
    }
    return out;
  }

  function sanitizeHistory(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const entry of value.slice(0, MAX_HISTORY)) {
      if (!entry || typeof entry !== "object") continue;
      const time = Number(entry.time);
      if (!Number.isFinite(time) || time <= 0) continue;
      const results = (Array.isArray(entry.results) ? entry.results : [])
        .map((result) => {
          if (!result || typeof result !== "object") return null;
          const image = safeImage(result.image);
          if (!image) return null;
          return {
            id: String(result.id ?? image),
            title: cleanText(result.title) || "K-pop Photocard",
            image,
            rarity:
              RARITY_ORDER[result.rarity] !== undefined ? result.rarity : "N"
          };
        })
        .filter(Boolean);
      if (!results.length) continue;
      const amount = Math.max(1, Math.floor(Number(entry.amount) || results.length));
      out.push({ time, amount, results });
    }
    return out;
  }

  function rollRarity(random) {
    const value = (typeof random === "function" ? random() : Math.random()) * 100;
    if (value < 2) return "SSR";
    if (value < 10) return "SR";
    if (value < 30) return "R";
    return "N";
  }

  function computeStats(collection) {
    const stats = {
      total: 0,
      unique: 0,
      duplicates: 0,
      rarityCounts: { N: 0, R: 0, SR: 0, SSR: 0 },
      copyCounts: { N: 0, R: 0, SR: 0, SSR: 0 }
    };
    const list = Array.isArray(collection) ? collection : [];
    for (const card of list) {
      if (!card || typeof card !== "object") continue;
      const rarity = RARITY_ORDER[card.rarity] !== undefined ? card.rarity : "N";
      const count = Math.max(1, Math.floor(Number(card.count) || 1));
      stats.unique += 1;
      stats.total += count;
      stats.rarityCounts[rarity] += 1;
      stats.copyCounts[rarity] += count;
    }
    stats.duplicates = Math.max(0, stats.total - stats.unique);
    return stats;
  }

  function filterCollection(collection, options) {
    const opts = options || {};
    const query = String(opts.query || "").trim().toLowerCase();
    const rarity =
      opts.rarity && opts.rarity !== "all" ? String(opts.rarity).toUpperCase() : "all";
    const sort = opts.sort || "recent";
    let list = (Array.isArray(collection) ? collection : []).filter((card) => {
      if (!card || typeof card !== "object") return false;
      if (rarity !== "all" && String(card.rarity || "").toUpperCase() !== rarity) {
        return false;
      }
      if (!query) return true;
      return [card.title, card.alt, card.source].some((value) =>
        String(value || "").toLowerCase().includes(query)
      );
    });
    const byTitle = (a, b) =>
      String(a.title || "").localeCompare(String(b.title || ""), undefined, {
        sensitivity: "base"
      });
    const lastTime = (card) => Number(card.lastPulled) || 0;
    list = list.slice().sort((a, b) => {
      if (sort === "oldest") {
        const ta = Number(a.firstPulled) || lastTime(a);
        const tb = Number(b.firstPulled) || lastTime(b);
        return ta - tb || byTitle(a, b);
      }
      if (sort === "name") return byTitle(a, b);
      if (sort === "rarity") {
        return (
          (RARITY_ORDER[b.rarity] ?? -1) - (RARITY_ORDER[a.rarity] ?? -1) ||
          byTitle(a, b)
        );
      }
      if (sort === "duplicates") {
        return (
          (Number(b.count) || 1) - (Number(a.count) || 1) || byTitle(a, b)
        );
      }
      return lastTime(b) - lastTime(a) || byTitle(a, b);
    });
    return list;
  }

  function bestRarity(cards) {
    let best = "";
    for (const card of Array.isArray(cards) ? cards : []) {
      if (!card || RARITY_ORDER[card.rarity] === undefined) continue;
      if (!best || RARITY_ORDER[card.rarity] > RARITY_ORDER[best]) {
        best = card.rarity;
      }
    }
    return best || "N";
  }

  function formatDateTime(value) {
    if (value === null || value === undefined || value === "") return "";
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat("en", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }).format(date);
    } catch {
      return date.toLocaleString();
    }
  }

  function formatDate(value) {
    if (value === null || value === undefined || value === "") return "";
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat("en", {
        year: "numeric",
        month: "short",
        day: "numeric"
      }).format(date);
    } catch {
      return date.toLocaleDateString();
    }
  }

  function hostOf(value) {
    if (typeof value !== "string" || !value.trim()) return "";
    try {
      return new URL(value).hostname.replace(/^www\./i, "");
    } catch {
      return "";
    }
  }

  return {
    RARITIES,
    RARITY_ORDER,
    RARITY_ODDS,
    MAX_POOL,
    MAX_HISTORY,
    cleanText,
    safeHttpUrl,
    safeImage,
    normalizeItem,
    sanitizePool,
    sanitizeCollection,
    sanitizeHistory,
    rollRarity,
    computeStats,
    filterCollection,
    bestRarity,
    formatDateTime,
    formatDate,
    hostOf
  };
});
