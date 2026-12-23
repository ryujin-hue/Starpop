(() => {
  "use strict";

  const core = window.StarpopCore;
  if (!core) {
    console.error("STARPOP: core.js failed to load.");
    return;
  }

  const {
    rollRarity,
    normalizeItem,
    sanitizePool,
    sanitizeCollection,
    sanitizeHistory,
    computeStats,
    filterCollection,
    bestRarity,
    formatDateTime,
    formatDate,
    hostOf,
    RARITY_ORDER,
    MAX_POOL,
    MAX_HISTORY
  } = core;

  const POOL_KEY = "starpop-gacha-pool-v1";
  const COLLECTION_KEY = "starpop-gacha-collection-v1";
  const HISTORY_KEY = "starpop-gacha-history-v1";
  const PAGE_SIZE = 50;
  const RARITIES = ["N", "R", "SR", "SSR"];

  let pool = [];
  let collection = [];
  let history = [];
  let lastResults = null;
  let lastPullAmount = 0;
  let loading = false;
  let activeRarity = "all";
  let currentRoute = "home";
  let statusInfo = {
    state: "loading",
    message: "Connecting to the Kpoprs photocard pool…",
    retry: false
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  const icon = (name, extra = "") =>
    `<svg class="icon ${extra}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  function rarityOf(card) {
    return card && RARITY_ORDER[card.rarity] !== undefined ? card.rarity : "N";
  }

  function rarityLabel(rarity) {
    return { N: "Standard", R: "Rare", SR: "Super Rare", SSR: "Signature" }[rarity] || "Photocard";
  }

  function readStore(key, fallback) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "null");
      return parsed == null ? fallback : parsed;
    } catch {
      return fallback;
    }
  }

  function save() {
    try {
      localStorage.setItem(POOL_KEY, JSON.stringify(pool.slice(0, MAX_POOL)));
      localStorage.setItem(COLLECTION_KEY, JSON.stringify(collection));
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)));
    } catch (error) {
      console.warn("STARPOP: could not save to localStorage", error);
    }
  }

  function syncBodyLock() {
    document.body.classList.toggle("modal-open", Boolean(document.querySelector("dialog[open]")));
  }

  function setStatus(state, message, retry = false) {
    statusInfo = { state, message, retry };
    renderStatus();
    syncControls();
  }

  function renderStatus() {
    const { state, message, retry } = statusInfo;
    let mark = "";
    if (state === "loading") mark = `<span class="spinner" aria-hidden="true"></span>`;
    else if (state === "ok") mark = `<span class="status-icon ok">${icon("check")}</span>`;
    else if (state === "warn") mark = `<span class="status-icon warn">${icon("warn")}</span>`;
    else if (state === "error") mark = `<span class="status-icon error">${icon("warn")}</span>`;
    const retryButton =
      retry && !loading
        ? `<button type="button" class="btn btn-ghost btn-sm js-retry">${icon("refresh")} Retry</button>`
        : "";
    const html = `${mark}<span class="status-text">${esc(message)}</span>${retryButton}`;
    $$(".js-status").forEach((el) => {
      el.className = `status js-status ${state}`;
      el.innerHTML = html;
    });
  }

  function syncControls() {
    const disabled = loading || pool.length === 0;
    $$(".js-pull").forEach((button) => {
      button.disabled = disabled;
    });
    $$(".js-last-results").forEach((button) => {
      button.hidden = !(lastResults && lastResults.length);
    });
    $$("[data-pool-count]").forEach((el) => {
      el.textContent = pool.length ? String(pool.length) : "—";
    });
  }

  function friendlyError(error) {
    if (!error) return "unknown error";
    if (error.name === "TimeoutError" || error.name === "AbortError") return "the request timed out";
    return error.message || String(error);
  }

  /* ---------- Pull experience ---------- */

  function pull(amount) {
    if (loading || !pool.length) return;
    const count = amount === 10 ? 10 : 1;
    const now = Date.now();
    const results = Array.from({ length: count }, () => ({
      ...pool[Math.floor(Math.random() * pool.length)],
      rarity: rollRarity()
    }));

    for (const card of results) {
      const owned = collection.find((item) => item.id === card.id);
      if (owned) {
        owned.count = Math.max(1, Number(owned.count) || 1) + 1;
        owned.rarity = card.rarity;
        owned.lastPulled = now;
        if (!owned.firstPulled) owned.firstPulled = now;
        card.isNew = false;
        card.duplicateCount = owned.count;
      } else {
        collection.push({
          id: card.id,
          image: card.image,
          title: card.title,
          alt: card.alt,
          source: card.source,
          date: card.date,
          rarity: card.rarity,
          count: 1,
          firstPulled: now,
          lastPulled: now
        });
        card.isNew = true;
        card.duplicateCount = 1;
      }
    }

    history.unshift({
      time: now,
      amount: count,
      results: results.map(({ id, title, image, rarity }) => ({ id, title, image, rarity }))
    });
    history = history.slice(0, MAX_HISTORY);
    lastResults = results;
    lastPullAmount = count;

    save();
    renderStats();
    syncControls();
    if (currentRoute === "collection") renderCollectionView();
    if (currentRoute === "history") renderHistoryView();
    openReveal(results, count);
  }

  function summaryChips(results) {
    const best = bestRarity(results);
    const newCount = results.filter((card) => card.isNew).length;
    const duplicateCount = results.length - newCount;
    const chips = [
      `<span class="summary-chip">${results.length} photocard${results.length === 1 ? "" : "s"}</span>`,
      `<span class="summary-chip rarity-${best.toLowerCase()}"><i class="dot"></i>Best rarity: ${best}</span>`
    ];
    if (newCount) chips.push(`<span class="summary-chip">${newCount} new</span>`);
    if (duplicateCount) {
      chips.push(
        `<span class="summary-chip">${duplicateCount} duplicate${duplicateCount === 1 ? "" : "s"}</span>`
      );
    }
    return chips.join("");
  }

  function openReveal(results, amount) {
    if (!results || !results.length) return;
    const dialog = $("#revealDialog");
    if (!dialog) return;
    const count = amount === 10 ? 10 : 1;
    $("#revealEyebrow").textContent = count === 10 ? "PULL 10 RESULT" : "PULL 1 RESULT";
    $("#revealTitle").textContent =
      results.length === 1 ? "Photocard revealed" : `${results.length} photocards revealed`;
    $("#revealSummary").innerHTML = summaryChips(results);
    const grid = $("#revealGrid");
    grid.className = `reveal-grid${results.length === 1 ? " single" : ""}`;
    grid.innerHTML = results
      .map((card, index) => cardMarkup(card, { variant: "reveal", index }))
      .join("");
    const again = $("#pullAgain");
    if (again) {
      again.dataset.amount = String(count);
      again.innerHTML = `${icon("spark")} Pull ${count} again`;
    }
    if (dialog.open) dialog.close();
    dialog.showModal();
    syncBodyLock();
  }

  function findCard(id) {
    if (!id) return null;
    const owned = collection.find((card) => card.id === id);
    if (owned) return owned;
    if (lastResults) {
      const result = lastResults.find((card) => card.id === id);
      if (result) return result;
    }
    for (const entry of history) {
      const found = entry.results.find((card) => card.id === id);
      if (found) return found;
    }
    return null;
  }

  function openDetail(card) {
    if (!card) return;
    const dialog = $("#cardDialog");
    if (!dialog) return;
    const owned = collection.find((item) => item.id === card.id);
    const data = owned ? { ...card, ...owned } : card;
    const rarity = rarityOf(data);
    const rarityEl = $("#detailRarity");
    rarityEl.textContent = rarity;
    rarityEl.className = `rarity-badge big rarity-${rarity.toLowerCase()}`;
    const frame = $("#detailVisual");
    if (frame) frame.classList.remove("is-error");
    const image = $("#detailImage");
    image.src = data.image || "";
    image.alt = data.alt || data.title || "K-pop photocard";
    $("#cardDialogTitle").textContent = data.title || "K-pop Photocard";
    const host = hostOf(data.source);
    const added = data.date ? formatDate(data.date) || data.date : "";
    $("#detailMeta").textContent =
      [host ? `Source: ${host}` : "", added ? `Added ${added}` : ""].filter(Boolean).join(" · ") ||
      "Original artwork from Kpoprs";
    const copies = Math.max(1, Math.floor(Number(data.count) || 1));
    $("#detailCount").textContent = `×${copies}`;
    $("#detailFirst").textContent = formatDateTime(data.firstPulled || data.lastPulled) || "—";
    $("#detailLast").textContent = formatDateTime(data.lastPulled) || "—";
    const source = $("#detailSource");
    if (typeof data.source === "string" && /^https:\/\//i.test(data.source)) {
      source.href = data.source;
      source.hidden = false;
    } else {
      source.hidden = true;
    }
    if (!dialog.open) dialog.showModal();
    syncBodyLock();
  }
  /* ---------- Card markup ---------- */

  function cardMarkup(card, options = {}) {
    const rarity = rarityOf(card);
    const count = Math.max(1, Math.floor(Number(card.count) || 1));
    const duplicateCount = Math.max(1, Math.floor(Number(card.duplicateCount) || count));
    const variant = options.variant || "grid";
    let badge = "";
    if (variant === "reveal") {
      badge = card.isNew
        ? `<span class="new-badge">New</span>`
        : `<span class="dup-badge" title="Duplicates">×${duplicateCount}</span>`;
    } else if (count > 1) {
      badge = `<span class="dup-badge" title="${count - 1} duplicate${count - 1 === 1 ? "" : "s"}">×${count}</span>`;
    }
    const style = variant === "reveal" ? ` style="--i:${Number(options.index) || 0}"` : "";
    const classes = `pcard rarity-${rarity.toLowerCase()} ${variant === "reveal" ? "reveal-card" : "grid-card"}`;
    return `<button type="button" class="${classes}" data-card-id="${esc(card.id)}" aria-label="${esc(card.title)} — ${rarity}${count > 1 ? `, ${count} copies` : ""}"${style}>
      <span class="pcard-frame">
        <span class="pcard-media media-frame">
          <img class="card-img" src="${esc(card.image)}" alt="${esc(card.alt || card.title)}" loading="${variant === "reveal" ? "eager" : "lazy"}" decoding="async">
          <span class="media-fallback"><span>Image unavailable</span></span>
        </span>
        <span class="rarity-badge">${rarity}</span>
        ${badge}
        <span class="pcard-shine" aria-hidden="true"></span>
      </span>
      <span class="pcard-info"><b>${esc(card.title)}</b><small>${rarityLabel(rarity)}</small></span>
    </button>`;
  }

  /* ---------- Pool presentation ---------- */

  function heroCardMarkup(card, index) {
    return `<figure class="hero-card hero-card-${index + 1} media-frame">
      <img class="card-img" src="${esc(card.image)}" alt="${esc(card.alt || card.title)}" ${index === 1 ? 'fetchpriority="high"' : ""} decoding="async">
      <div class="media-fallback"><span>Artwork unavailable</span></div>
      <figcaption><span class="hero-card-brand">STARPOP</span><small>${esc(card.title)}</small></figcaption>
    </figure>`;
  }

  function heroEmptyMarkup() {
    return `<div class="hero-empty glass-soft">
      <span class="hero-empty-emblem" aria-hidden="true">${icon("star", "icon-fill")}</span>
      <strong>Artwork is taking a break</strong>
      <p>The live photocard pool is unavailable right now. Reconnect to Kpoprs to load real cards.</p>
      <button type="button" class="btn btn-ghost btn-sm js-retry">${icon("refresh")} Retry</button>
    </div>`;
  }

  function renderHeroVisual() {
    const host = $("#heroCards");
    if (!host) return;
    if (pool.length) {
      const picks = [pool[0], pool[1] || pool[0], pool[2] || pool[1] || pool[0]];
      host.classList.remove("is-empty");
      host.innerHTML = picks.map(heroCardMarkup).join("");
    } else if (loading) {
      host.classList.remove("is-empty");
      host.innerHTML = `<div class="hero-card skeleton" aria-hidden="true"></div><div class="hero-card hero-card-2 skeleton" aria-hidden="true"></div><div class="hero-card skeleton" aria-hidden="true"></div>`;
    } else {
      host.classList.add("is-empty");
      host.innerHTML = heroEmptyMarkup();
    }
  }

  function renderFeatured() {
    const host = $("#featuredPanel");
    if (!host) return;
    if (pool.length) {
      const featured = pool[0];
      const thumbs = [pool[1], pool[2], pool[3]].filter(Boolean).slice(0, 2);
      const sourceHost = hostOf(featured.source) || "Kpoprs / DBKPOP";
      const added = formatDate(featured.date) || "Live pool";
      host.innerHTML = `<div class="featured-layout">
        <figure class="featured-visual media-frame">
          <img class="card-img" src="${esc(featured.image)}" alt="${esc(featured.alt || featured.title)}" loading="lazy" decoding="async">
          <div class="media-fallback"><span>Artwork unavailable</span></div>
          <figcaption class="featured-tag">Featured photocard</figcaption>
        </figure>
        <div class="featured-copy">
          <p class="eyebrow">FROM THE LIVE POOL</p>
          <h3 class="featured-title">${esc(featured.title)}</h3>
          <p class="featured-desc">Collected straight from the live Kpoprs pool. Original artwork, shown in full, with every card waiting in the Starlight Collection.</p>
          <dl class="meta-list">
            <div><dt>Source</dt><dd>${esc(sourceHost)}</dd></div>
            <div><dt>Added</dt><dd>${esc(added)}</dd></div>
            <div><dt>Rarity range</dt><dd>N – SSR</dd></div>
          </dl>
          <div class="featured-actions">
            <a class="btn btn-primary" href="#/gacha">${icon("spark")} Pull this collection</a>
            ${featured.source ? `<a class="btn btn-ghost" href="${esc(featured.source)}" target="_blank" rel="noopener noreferrer">Original source ${icon("arrow-up-right")}</a>` : ""}
          </div>
          ${thumbs.length ? `<div class="featured-thumbs">${thumbs.map((item) => `<figure class="featured-thumb media-frame" title="${esc(item.title)}"><img class="card-img" src="${esc(item.image)}" alt="${esc(item.alt || item.title)}" loading="lazy" decoding="async"><div class="media-fallback"></div></figure>`).join("")}</div>` : ""}
        </div>
      </div>`;
    } else if (loading) {
      host.innerHTML = `<div class="featured-skeleton" aria-hidden="true"><div class="skeleton featured-skel-visual"></div><div class="featured-skel-copy"><div class="skeleton skel-line short"></div><div class="skeleton skel-line tall"></div><div class="skeleton skel-line"></div><div class="skeleton skel-line short"></div></div></div>`;
    } else {
      host.innerHTML = `<div class="empty-state"><span class="empty-icon" aria-hidden="true">${icon("spark")}</span><h3>Featured artwork is unavailable</h3><p>The live pool could not be loaded, so there is no featured photocard yet. Retry to reconnect to Kpoprs.</p><button type="button" class="btn btn-ghost js-retry">${icon("refresh")} Retry</button></div>`;
    }
  }

  function renderPoolPreviews() {
    const images = pool.slice(0, 4);
    $$(".js-pool-preview").forEach((el) => {
      el.innerHTML = images
        .map((card) => `<img src="${esc(card.image)}" alt="" loading="lazy" decoding="async">`)
        .join("");
    });
  }

  function renderPoolUI() {
    renderHeroVisual();
    renderFeatured();
    renderPoolPreviews();
    syncControls();
  }

  /* ---------- Collection & stats ---------- */

  function rarityBarMarkup(stats) {
    const total = stats.unique;
    const segments = RARITIES.map((rarity) => {
      const pct = total ? (stats.rarityCounts[rarity] / total) * 100 : 0;
      return pct > 0
        ? `<span class="rarity-seg rarity-${rarity.toLowerCase()}" style="width:${pct.toFixed(2)}%"></span>`
        : "";
    }).join("");
    const legend = RARITIES.map(
      (rarity) =>
        `<li class="rarity-legend-item rarity-${rarity.toLowerCase()}"><i class="dot"></i><span>${rarity}</span><b>${stats.rarityCounts[rarity]}</b></li>`
    ).join("");
    const label = RARITIES.map((rarity) => `${rarity} ${stats.rarityCounts[rarity]}`).join(", ");
    return `<div class="rarity-bar" role="img" aria-label="Rarity breakdown: ${label}">${segments || '<span class="rarity-seg empty"></span>'}</div><ul class="rarity-legend">${legend}</ul>`;
  }

  function summaryMarkup(stats) {
    const progress = pool.length
      ? `${Math.min(100, Math.round((stats.unique / pool.length) * 100))}%`
      : "—";
    const items = [
      { label: "Cards owned", value: stats.total },
      { label: "Unique cards", value: stats.unique },
      { label: "Duplicates", value: stats.duplicates },
      { label: "Pool progress", value: progress }
    ];
    return `<div class="summary-grid">
      <div class="summary-stats">${items.map((item) => `<div class="stat"><span class="stat-label">${item.label}</span><strong class="stat-value">${esc(String(item.value))}</strong></div>`).join("")}</div>
      <div class="rarity-breakdown"><p class="mini-label">Rarity breakdown</p>${rarityBarMarkup(stats)}</div>
    </div>`;
  }

  function renderCollectionPreview(stats) {
    const host = $("#collectionPreview");
    if (!host) return;
    if (!collection.length) {
      host.innerHTML = `<div class="empty-state compact"><span class="empty-icon" aria-hidden="true">${icon("collection")}</span><h3>Your collection starts here</h3><p>Pull your first photocard to open the vault. Every card you keep is saved on this device.</p><a class="btn btn-primary" href="#/gacha">${icon("spark")} Start pulling</a></div>`;
      return;
    }
    const latest = filterCollection(collection, { sort: "recent" }).slice(0, 4);
    host.innerHTML = `${summaryMarkup(stats)}<div class="preview-grid">${latest.map((card) => cardMarkup(card)).join("")}</div>`;
  }

  function renderStats() {
    const stats = computeStats(collection);
    $$("[data-total-cards]").forEach((el) => (el.textContent = String(stats.total)));
    $$("[data-unique-cards]").forEach((el) => (el.textContent = String(stats.unique)));
    const summary = $("#collectionSummary");
    if (summary) summary.innerHTML = summaryMarkup(stats);
    renderCollectionPreview(stats);
  }

  function renderCollectionView() {
    const grid = $("#collectionGrid");
    const emptyAll = $("#collectionEmptyAll");
    const emptyFilter = $("#collectionEmptyFilter");
    const countLabel = $("#collectionResultCount");
    if (!grid || !emptyAll || !emptyFilter) return;
    const stats = computeStats(collection);
    $$(".filter-chip").forEach((chip) => {
      const rarity = chip.dataset.rarity;
      const countEl = chip.querySelector("b");
      const count = rarity === "all" ? collection.length : stats.rarityCounts[rarity] || 0;
      if (countEl) countEl.textContent = String(count);
      const active = rarity === activeRarity;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const summary = $("#collectionSummary");
    if (summary) summary.innerHTML = summaryMarkup(stats);
    if (!collection.length) {
      grid.innerHTML = "";
      grid.hidden = true;
      emptyFilter.hidden = true;
      emptyAll.hidden = false;
      if (countLabel) countLabel.textContent = "";
      return;
    }
    emptyAll.hidden = true;
    const list = filterCollection(collection, {
      query: $("#collectionSearch") ? $("#collectionSearch").value : "",
      rarity: activeRarity,
      sort: $("#collectionSort") ? $("#collectionSort").value : "recent"
    });
    if (!list.length) {
      grid.innerHTML = "";
      grid.hidden = true;
      emptyFilter.hidden = false;
      if (countLabel) countLabel.textContent = "No cards match your search or filter.";
      return;
    }
    emptyFilter.hidden = true;
    grid.hidden = false;
    grid.innerHTML = list.map((card) => cardMarkup(card)).join("");
    if (countLabel) {
      countLabel.textContent = `Showing ${list.length} of ${collection.length} unique card${collection.length === 1 ? "" : "s"}.`;
    }
  }

  /* ---------- History ---------- */

  function historyRowMarkup(entry) {
    const amount = Math.max(1, Math.floor(Number(entry.amount) || entry.results.length));
    const best = bestRarity(entry.results);
    const iso = new Date(entry.time).toISOString();
    const thumbs = entry.results
      .map((result) => {
        const rarity = rarityOf(result);
        return `<button type="button" class="history-thumb rarity-${rarity.toLowerCase()}" data-card-id="${esc(result.id)}" aria-label="${esc(result.title)} — ${rarity}"><img class="card-img" src="${esc(result.image)}" alt="" loading="lazy" decoding="async"><span class="history-thumb-rarity">${rarity}</span></button>`;
      })
      .join("");
    return `<article class="history-row glass-soft">
      <header class="history-row-head">
        <span class="history-type">Pull ${amount}</span>
        <time datetime="${esc(iso)}">${esc(formatDateTime(entry.time) || "Unknown time")}</time>
        <span class="history-best rarity-${best.toLowerCase()}"><i class="dot"></i>Best: ${best}</span>
      </header>
      <div class="history-cards">${thumbs}</div>
    </article>`;
  }

  function renderHistoryView() {
    const list = $("#historyList");
    const empty = $("#historyEmpty");
    const summary = $("#historySummary");
    const clearButton = $("#clearHistory");
    if (!list || !empty) return;
    if (clearButton) clearButton.disabled = history.length === 0;
    if (!history.length) {
      list.innerHTML = "";
      list.hidden = true;
      empty.hidden = false;
      if (summary) summary.innerHTML = "";
      return;
    }
    empty.hidden = true;
    list.hidden = false;
    const totalCards = history.reduce((sum, entry) => sum + entry.results.length, 0);
    if (summary) {
      summary.innerHTML = `<span>${history.length} pull${history.length === 1 ? "" : "s"} recorded</span><span class="dot-sep" aria-hidden="true">·</span><span>${totalCards} cards obtained</span><span class="dot-sep" aria-hidden="true">·</span><span>Latest: ${esc(formatDateTime(history[0].time) || "—")}</span>`;
    }
    list.innerHTML = history.map(historyRowMarkup).join("");
  }
  /* ---------- Gacha rooms ---------- */

  function gachaRoomMarkup() {
    return `<div class="gacha-banner glass">
      <div class="gacha-banner-main">
        <span class="gacha-emblem" aria-hidden="true">${icon("spark")}</span>
        <div>
          <p class="eyebrow">LIVE POOL</p>
          <h3>Starlight Collection</h3>
          <p class="muted">Real photocard artwork from Kpoprs · N to SSR rarities</p>
        </div>
      </div>
      <div class="gacha-banner-meta">
        <div class="pool-count"><strong data-pool-count>—</strong><span>cards in pool</span></div>
        <div class="pool-strip js-pool-preview" aria-hidden="true"></div>
      </div>
    </div>
    <div class="pull-actions">
      <button type="button" class="pull-card js-pull" data-pull="1">
        <span class="pull-num">01</span>
        <span class="pull-copy"><strong>Pull 1</strong><span>One free photocard</span></span>
        <span class="pull-go" aria-hidden="true">${icon("arrow-up-right")}</span>
      </button>
      <button type="button" class="pull-card pull-card-ten js-pull" data-pull="10">
        <span class="pull-num">10</span>
        <span class="pull-copy"><strong>Pull 10</strong><span>Ten free photocards</span></span>
        <span class="pull-go" aria-hidden="true">${icon("arrow-up-right")}</span>
      </button>
    </div>
    <div class="gacha-meta-row">
      <span class="free-pill">${icon("spark")} Free pulls · unlimited</span>
      <button type="button" class="text-button js-last-results" hidden>View last pull</button>
    </div>
    <div class="rates-panel glass-soft">
      <div class="rates-head"><span>Rarity rates</span><span class="muted">Odds per pull</span></div>
      <ul class="rates-list">
        <li class="rate rarity-n"><span class="rate-name"><i class="dot"></i>N</span><strong>70%</strong></li>
        <li class="rate rarity-r"><span class="rate-name"><i class="dot"></i>R</span><strong>20%</strong></li>
        <li class="rate rarity-sr"><span class="rate-name"><i class="dot"></i>SR</span><strong>8%</strong></li>
        <li class="rate rarity-ssr"><span class="rate-name"><i class="dot"></i>SSR</span><strong>2%</strong></li>
      </ul>
    </div>
    <div class="status js-status loading" role="status" aria-live="polite">${icon("spark")}<span class="status-text">Connecting to the Kpoprs photocard pool…</span></div>`;
  }

  function renderGachaRooms() {
    $$("[data-gacha-room]").forEach((room) => {
      room.innerHTML = gachaRoomMarkup();
    });
    renderStatus();
    renderPoolPreviews();
  }

  /* ---------- API ---------- */

  async function loadPool() {
    if (loading) return;
    loading = true;
    setStatus("loading", "Connecting to the Kpoprs photocard pool…");
    syncControls();
    try {
      const response = await fetch(`/api/media?page=1&per_page=${PAGE_SIZE}`, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(40000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = typeof data.error === "string" && data.error ? data.error : "";
        throw new Error(detail || `HTTP ${response.status}`);
      }
      const rows = Array.isArray(data.items) ? data.items : Array.isArray(data) ? data : [];
      const incoming = rows.map(normalizeItem).filter(Boolean);
      if (incoming.length) {
        const map = new Map(pool.map((card) => [card.id, card]));
        incoming.forEach((card) => map.set(card.id, card));
        pool = Array.from(map.values()).slice(0, MAX_POOL);
        save();
        renderPoolUI();
        setStatus("ok", `Pool ready — ${pool.length} real photocards from Kpoprs.`);
      } else if (pool.length) {
        setStatus("warn", `Kpoprs returned no new cards. Using ${pool.length} saved cards.`, true);
      } else {
        setStatus("error", "Kpoprs returned no photocards yet. Retry in a moment.", true);
      }
    } catch (error) {
      console.error("STARPOP pool error", error);
      const reason = friendlyError(error);
      if (pool.length) {
        setStatus("warn", `Could not refresh the pool (${reason}). Using ${pool.length} saved cards.`, true);
      } else {
        setStatus("error", `Could not load the photocard pool (${reason}). Check your connection and retry.`, true);
      }
    } finally {
      loading = false;
      if (!pool.length) renderPoolUI();
      renderStatus();
      syncControls();
    }
  }

  /* ---------- Routing ---------- */

  const ROUTES = {
    home: { title: "STARPOP — K-pop Photocard Gacha" },
    gacha: { title: "Gacha Room — STARPOP" },
    collection: { title: "My Collection — STARPOP" },
    history: { title: "Pull History — STARPOP" }
  };

  function routeFromHash() {
    const hash = (location.hash || "").toLowerCase();
    if (hash === "#/gacha" || hash === "#gacha") return "gacha";
    if (hash === "#/collection" || hash === "#collection") return "collection";
    if (hash === "#/history" || hash === "#history") return "history";
    return "home";
  }

  function applyRoute(route, options = {}) {
    if (!ROUTES[route]) route = "home";
    currentRoute = route;
    $$(".view").forEach((view) => {
      view.hidden = view.dataset.view !== route;
    });
    $$(".site-nav a[data-route], .mobile-nav a[data-route]").forEach((link) => {
      const active = link.dataset.route === route;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    document.title = ROUTES[route].title;
    if (route === "collection") renderCollectionView();
    if (route === "history") renderHistoryView();
    if (options.focus) {
      const heading = $(`.view[data-view="${route}"] h1`);
      if (heading) heading.focus({ preventScroll: true });
    }
    if (options.scroll !== false) window.scrollTo(0, 0);
  }

  /* ---------- Events ---------- */

  function bind() {
    window.addEventListener("hashchange", () => {
      applyRoute(routeFromHash(), { focus: true });
    });

    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      const pullButton = target.closest(".js-pull");
      if (pullButton) {
        pull(Number(pullButton.dataset.pull) || 1);
        return;
      }
      if (target.closest(".js-retry")) {
        loadPool();
        return;
      }
      if (target.closest(".js-last-results")) {
        if (lastResults && lastResults.length) openReveal(lastResults, lastPullAmount);
        return;
      }
      const closeButton = target.closest(".js-close-dialog");
      if (closeButton) {
        const dialog = closeButton.closest("dialog");
        if (dialog) dialog.close();
        return;
      }
      if (target.closest("#revealCollectionLink")) {
        const dialog = $("#revealDialog");
        if (dialog && dialog.open) dialog.close();
        return;
      }
      const cardTrigger = target.closest("[data-card-id]");
      if (cardTrigger) {
        const card = findCard(cardTrigger.dataset.cardId);
        if (card) openDetail(card);
        return;
      }
      const filterChip = target.closest(".filter-chip");
      if (filterChip) {
        activeRarity = filterChip.dataset.rarity || "all";
        renderCollectionView();
        return;
      }
      if (target.closest(".js-clear-filters")) {
        activeRarity = "all";
        const search = $("#collectionSearch");
        if (search) search.value = "";
        renderCollectionView();
        return;
      }
      if (target.closest("#clearHistory")) {
        if (history.length) {
          const dialog = $("#confirmDialog");
          if (dialog && !dialog.open) dialog.showModal();
          syncBodyLock();
        }
        return;
      }
      if (target.closest("#confirmClearHistory")) {
        history = [];
        save();
        renderHistoryView();
        syncControls();
        const dialog = $("#confirmDialog");
        if (dialog && dialog.open) dialog.close();
        syncBodyLock();
      }
    });

    document.addEventListener(
      "error",
      (event) => {
        const img = event.target;
        if (!(img instanceof HTMLImageElement)) return;
        const frame = img.closest(".media-frame");
        if (frame) frame.classList.add("is-error");
        const thumb = img.closest(".history-thumb");
        if (thumb) thumb.classList.add("is-error");
      },
      true
    );

    const search = $("#collectionSearch");
    if (search) search.addEventListener("input", () => renderCollectionView());
    const sort = $("#collectionSort");
    if (sort) sort.addEventListener("change", () => renderCollectionView());

    const again = $("#pullAgain");
    if (again) {
      again.addEventListener("click", () => {
        const amount = Number(again.dataset.amount) === 10 ? 10 : 1;
        const dialog = $("#revealDialog");
        if (dialog && dialog.open) dialog.close();
        pull(amount);
      });
    }

    $$("dialog").forEach((dialog) => {
      dialog.addEventListener("close", () => {
        syncBodyLock();
        syncControls();
      });
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
    });
  }

  /* ---------- Init ---------- */

  function init() {
    pool = sanitizePool(readStore(POOL_KEY, []), MAX_POOL);
    collection = sanitizeCollection(readStore(COLLECTION_KEY, []));
    history = sanitizeHistory(readStore(HISTORY_KEY, []));

    renderGachaRooms();
    renderStats();
    renderCollectionView();
    renderHistoryView();
    bind();
    applyRoute(routeFromHash(), { focus: false, scroll: false });
    if (pool.length) renderPoolUI();
    else syncControls();
    loadPool();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

})();
