const KPOPRS_API = "https://kpoprs-api.mlvv.workers.dev/media";

function imageCandidates(record) {
  const sizes = record?.media_details?.sizes || {};
  const embedded = record?._embedded?.["wp:featuredmedia"]?.[0] || {};
  return [
    record?.source_url,
    ...Object.values(sizes).map((size) => size?.source_url),
    embedded?.source_url,
    embedded?.media_details?.sizes?.large?.source_url,
    record?.jetpack_featured_media_url,
    record?.guid?.rendered
  ];
}

function safeImage(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol === "http:") parsed.protocol = "https:";
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function cleanText(value) {
  return typeof value === "string"
    ? value.replace(/<[^>]*>/g, "").replace(/&#038;/g, "&").trim()
    : "";
}

export async function onRequest({ request }) {
  const incoming = new URL(request.url);
  const perPageRaw = Number(incoming.searchParams.get("per_page") || 50);
  const pageRaw = Number(incoming.searchParams.get("page") || 1);
  const perPage = Number.isFinite(perPageRaw) ? Math.min(50, Math.max(1, perPageRaw)) : 50;
  const page = Number.isFinite(pageRaw) ? Math.max(1, pageRaw) : 1;
  const upstream = new URL(KPOPRS_API);
  upstream.searchParams.set("per_page", String(perPage));
  upstream.searchParams.set("page", String(page));
  const query = incoming.searchParams.get("q");
  if (query) upstream.searchParams.set("q", query.slice(0, 120));

  let response;
  try {
    response = await fetch(upstream.toString(), {
      headers: { Accept: "application/json" },
      cf: { cacheTtl: 300, cacheEverything: true }
    });
  } catch (error) {
    return Response.json({ items: [], count: 0, error: "Tidak dapat menghubungi Kpoprs.", detail: String(error) }, {
      status: 502,
      headers: { "Cache-Control": "no-store" }
    });
  }

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 400);
    return Response.json({
      items: [],
      count: 0,
      error: `Kpoprs memulangkan HTTP ${response.status}.`,
      detail
    }, {
      status: response.status === 429 ? 429 : 502,
      headers: { "Cache-Control": "no-store" }
    });
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    return Response.json({ items: [], count: 0, error: "Respons Kpoprs bukan JSON yang sah." }, { status: 502 });
  }

  const records = Array.isArray(payload) ? payload
    : Array.isArray(payload?.items) ? payload.items
    : Array.isArray(payload?.data) ? payload.data
    : null;
  if (!records) {
    return Response.json({ items: [], count: 0, error: "Format data media Kpoprs tidak sah." }, { status: 502 });
  }

  const items = records.flatMap((record) => {
    const image = imageCandidates(record).map(safeImage).find(Boolean);
    if (!image) return [];
    const title = cleanText(record?.title?.rendered || record?.title || record?.name);
    const alt = cleanText(record?.alt_text || record?.alt || record?.description?.rendered);
    const source = typeof record?.link === "string" && /^https?:\/\//i.test(record.link)
      ? record.link.replace(/^http:/i, "https:") : "https://dbkpop.com/";
    return [{
      id: String(record?.id ?? image),
      image,
      alt: alt || title || "Foto K-pop",
      title: title || alt || "Foto K-pop",
      source,
      date: record?.date || ""
    }];
  });

  return Response.json({
    items,
    count: items.length,
    page,
    source: "Kpoprs / DBKPOP",
    attribution: "Imej dipaparkan daripada hos asal dan tidak disalin ke STARPOP."
  }, {
    headers: { "Cache-Control": "public, max-age=60, s-maxage=300" }
  });
}
