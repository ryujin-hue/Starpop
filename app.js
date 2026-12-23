const $ = (selector) => document.querySelector(selector);
const STORAGE_KEY = "starpop-catalogue-v1";
let items = [];
let collection = new Set();
let query = "";
let busy = false;

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function imageURL(item) {
  const sizes = item?.media_details?.sizes || {};
  const embedded = item?._embedded?.["wp:featuredmedia"]?.[0] || {};
  const candidates = [
    item?.image,
    item?.source_url,
    ...Object.values(sizes).map((size) => size?.source_url),
    embedded?.source_url,
    embedded?.media_details?.sizes?.large?.source_url,
    item?.jetpack_featured_media_url,
    item?.guid?.rendered
  ];
  for (const candidate of candidates) {
    if (typeof candidate !== "string" || !candidate.trim()) continue;
    try {
      const url = new URL(candidate.trim());
      if (url.protocol === "http:") url.protocol = "https:";
      if (url.protocol === "https:") return url.toString();
    } catch { /* Try the next WordPress image field. */ }
  }
  return "";
}

function normalize(item) {
  const image = imageURL(item);
  if (!image) return null;
  const titleValue = typeof item.title === "string" ? item.title : item.title?.rendered;
  const title = titleValue ? titleValue.replace(/<[^>]*>/g, "").trim() : "";
  const alt = item.alt_text || item.alt || title || "Foto K-pop";
  return {
    id: String(item.id ?? image),
    image,
    title: title || alt,
    alt,
    source: typeof item.link === "string" && /^https?:\/\//i.test(item.link)
      ? item.link.replace(/^http:/i, "https:") : "https://dbkpop.com/",
    date: item.date || ""
  };
}

function cardMarkup(item, selected = false) {
  const action = selected
    ? '<span class="catalogue-added">Dalam koleksi</span>'
    : `<button class="catalogue-add" data-add="${escapeHTML(item.id)}">＋ Simpan</button>`;
  return `<article class="card catalogue-card">
    <div class="art"><img class="card-photo" src="${escapeHTML(item.image)}" alt="${escapeHTML(item.alt)}" loading="lazy" decoding="async">
      <span class="rarity">PHOTO</span>
    </div>
    <h3>${escapeHTML(item.title)}</h3>
    <p><a class="image-credit" href="${escapeHTML(item.source)}" target="_blank" rel="noopener noreferrer">Lihat sumber</a></p>
    ${action}
  </article>`;
}

function render() {
  const term = query.toLocaleLowerCase("ms");
  const visible = items.filter((item) =>
    `${item.title} ${item.alt}`.toLocaleLowerCase("ms").includes(term)
  );
  $("#catalogue").innerHTML = visible.map((item) =>
    cardMarkup(item, collection.has(item.id))
  ).join("");
  $("#empty").hidden = visible.length > 0;
  $("#empty").textContent = items.length
    ? "Tiada foto sepadan dengan carian."
    : "Belum ada foto tersedia daripada sumber API.";
  const saved = items.filter((item) => collection.has(item.id));
  $("#savedCount").textContent = collection.size;
  $("#savedTotal").textContent = collection.size;
  $("#savedCollection").innerHTML = saved.map((item) => cardMarkup(item, true)).join("");
  $("#savedEmpty").hidden = saved.length > 0;
  $("#savedEmpty").textContent = "Koleksi kamu masih kosong. Pilih foto daripada katalog.";
}

function saveCollection() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...collection]));
}

async function loadCatalogue() {
  $("#status").textContent = "Sedang memuatkan foto daripada Kpoprs…";
  try {
    const response = await fetch("/api/media?per_page=50&page=1", { cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = payload.detail ? ` — ${payload.detail}` : "";
      throw new Error(`${payload.error || payload.detail || `API memulangkan HTTP ${response.status}`}${detail}`);
    }
    if (!Array.isArray(payload.items)) throw new Error("Format respons API tidak sah.");
    items = payload.items.map(normalize).filter(Boolean);
    $("#status").textContent = items.length
      ? `${items.length} foto dimuatkan · Sumber: DBKPOP melalui Kpoprs`
      : "API berjaya dihubungi tetapi rekodnya tiada URL gambar yang boleh digunakan.";
  } catch (error) {
    console.error("STARPOP catalogue:", error);
    $("#status").textContent = `Gagal memuatkan katalog: ${error.message || "Ralat tidak diketahui"}`;
  }
  render();
}

function bind() {
  $("#search").addEventListener("input", (event) => {
    query = event.target.value.trim();
    render();
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-add]");
    if (!button) return;
    const id = button.dataset.add;
    if (collection.has(id)) return;
    collection.add(id);
    saveCollection();
    render();
  });
  $("#clearCollection").addEventListener("click", () => {
    if (!collection.size || !confirm("Kosongkan koleksi yang disimpan?")) return;
    collection.clear();
    saveCollection();
    render();
  });
  $("#theme").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme !== "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("starpop-theme", dark ? "dark" : "light");
    $("#theme").textContent = dark ? "☀" : "☾";
  });
  if (localStorage.getItem("starpop-theme") === "dark") {
    document.documentElement.dataset.theme = "dark";
    $("#theme").textContent = "☀";
  }
}

try {
  const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  if (Array.isArray(stored)) collection = new Set(stored.map(String));
} catch {
  collection = new Set();
}
bind();
loadCatalogue();
