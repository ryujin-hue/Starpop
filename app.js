const $ = (selector) => document.querySelector(selector);
const STORAGE_KEY = "starpop-photo-archive-v3";
const PAGE_SIZE = 30;
let photos = [];
let saved = new Set();
let page = 1;
let hasMore = true;
let loading = false;
let savedOnly = false;
let query = "";

function text(value) {
  return String(value ?? "").replace(/<[^>]*>/g, "").replace(/&#038;/g, "&").trim();
}
function safeUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (url.protocol === "http:") url.protocol = "https:";
    return url.protocol === "https:" ? url.href : "";
  } catch { return ""; }
}
function imageUrl(item) {
  const sizes = item?.media_details?.sizes || {};
  const embedded = item?._embedded?.["wp:featuredmedia"]?.[0] || {};
  const values = [
    item?.image, item?.source_url,
    ...Object.values(sizes).map((size) => size?.source_url),
    embedded?.source_url, embedded?.media_details?.sizes?.large?.source_url,
    item?.jetpack_featured_media_url, item?.guid?.rendered
  ];
  return values.map(safeUrl).find(Boolean) || "";
}
function normalize(item) {
  const image = imageUrl(item);
  if (!image) return null;
  const title = text(item?.title?.rendered || item?.title || item?.name || item?.alt_text) || "Foto K-pop";
  const source = safeUrl(item?.link) || "https://dbkpop.com/";
  return { id: String(item?.id ?? image), image, title, alt: text(item?.alt_text) || title, source };
}
function loadSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (Array.isArray(value)) saved = new Set(value.map(String));
  } catch { saved = new Set(); }
}
function persistSaved() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...saved]));
}
function updateSavedCount() {
  $("#savedBadge").textContent = saved.size;
  $("#savedFilterCount").textContent = saved.size;
}
function card(photo) {
  const isSaved = saved.has(photo.id);
  return `<article class="photo-card-item">
    <div class="photo-frame">
      <div class="photo-fallback" aria-hidden="true">✳</div>
      <img src="${photo.image}" alt="${photo.alt}" loading="lazy" decoding="async">
      <button class="save-button ${isSaved ? "saved" : ""}" data-save="${encodeURIComponent(photo.id)}" aria-label="${isSaved ? "Buang daripada koleksi" : "Simpan foto"}" title="${isSaved ? "Disimpan" : "Simpan"}">${isSaved ? "♥" : "＋"}</button>
    </div>
    <div class="photo-meta"><p class="photo-title" title="${escapeHtml(photo.title)}">${escapeHtml(photo.title)}</p><a class="photo-source" href="${photo.source}" target="_blank" rel="noopener noreferrer">Sumber asal ↗</a></div>
  </article>`;
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function filtered() {
  const term = query.toLocaleLowerCase("ms");
  return photos.filter(p => (!savedOnly || saved.has(p.id)) && (!term || p.title.toLocaleLowerCase("ms").includes(term)));
}
function render() {
  const visible = filtered();
  $("#photoGrid").innerHTML = visible.map(card).join("");
  $("#resultCount").textContent = String(visible.length).padStart(2, "0");
  $("#emptyState").hidden = visible.length > 0;
  $("#savedGrid").innerHTML = photos.filter(p => saved.has(p.id)).map(card).join("");
  $("#savedEmpty").hidden = saved.size > 0;
  $("#savedBadge").textContent = saved.size;
  $("#savedFilterCount").textContent = saved.size;
  $("#allFilter").classList.toggle("active", !savedOnly);
  $("#savedFilter").classList.toggle("active", savedOnly);
  $("#loadMore").hidden = savedOnly || !hasMore || loading || Boolean(query);
}
function status(message, error = false, busy = false) {
  $("#apiStatus").innerHTML = `${busy ? '<span class="spinner"></span>' : error ? '<span class="status-error">!</span>' : '<span class="live-dot"></span>'}<span>${escapeHtml(message)}</span>`;
  $("#apiStatus").style.color = error ? "var(--pink)" : "";
}
async function loadPage(reset = false) {
  if (loading || (!hasMore && !reset)) return;
  if (reset) { page = 1; hasMore = true; photos = []; }
  loading = true;
  $("#loadMore").hidden = true;
  status("Mengambil data foto daripada Kpoprs / DBKPOP…", false, true);
  try {
    const response = await fetch(`/api/media?page=${page}&per_page=${PAGE_SIZE}`, { cache: "no-store", headers: { Accept: "application/json" } });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = [payload.error, payload.detail].filter(Boolean).join(" — ");
      throw new Error(detail || `Permintaan gagal (HTTP ${response.status})`);
    }
    if (!Array.isArray(payload.items)) throw new Error("Format respons API tidak sah.");
    const incoming = payload.items.map(normalize).filter(Boolean);
    const seen = new Set(photos.map(p => p.id));
    const unique = incoming.filter(p => !seen.has(p.id));
    photos = photos.concat(unique);
    hasMore = incoming.length >= PAGE_SIZE && unique.length > 0;
    page += 1;
    status(photos.length ? `${photos.length} foto tersedia · Sumber data: DBKPOP melalui Kpoprs` : "API dapat dihubungi, tetapi tiada foto dengan URL imej yang sah.", !photos.length);
  } catch (error) {
    console.error("STARPOP API:", error);
    status(`Gagal memuatkan data: ${error.message}`, true);
  } finally {
    loading = false;
    render();
  }
}
function bind() {
  $("#searchInput").addEventListener("input", e => { query = e.target.value.trim(); render(); });
  $("#allFilter").addEventListener("click", () => { savedOnly = false; render(); });
  $("#savedFilter").addEventListener("click", () => { savedOnly = true; render(); });
  $("#loadMore").addEventListener("click", () => loadPage());
  document.addEventListener("click", e => {
    const button = e.target.closest("[data-save]");
    if (!button) return;
    const id = decodeURIComponent(button.dataset.save);
    if (saved.has(id)) saved.delete(id); else saved.add(id);
    persistSaved();
    render();
  });
  $("#clearSaved").addEventListener("click", () => {
    if (!saved.size || !confirm("Kosongkan semua foto yang disimpan?")) return;
    saved.clear(); persistSaved(); render();
  });
  $("#themeToggle").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme !== "light";
    document.documentElement.dataset.theme = dark ? "light" : "dark";
    localStorage.setItem("starpop-theme-v3", dark ? "light" : "dark");
    $("#themeToggle").textContent = dark ? "☀" : "☾";
  });
  if (localStorage.getItem("starpop-theme-v3") === "light") {
    document.documentElement.dataset.theme = "light";
    $("#themeToggle").textContent = "☀";
  }
}
loadSaved();
bind();
updateSavedCount();
loadPage(true);
