const KPOPRS_API = "https://kpoprs-api.mlvv.workers.dev/media";

function safeImage(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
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
  } catch {
    return Response.json({ items: [], count: 0, error: "Tidak dapat menghubungi Kpoprs." }, {
      status: 502,
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (!response.ok) {
    return Response.json({ items: [], count: 0, error: `Kpoprs memulangkan HTTP ${response.status}.` }, {
      status: response.status === 429 ? 429 : 502,
      headers: { "Cache-Control": "no-store" }
    });
  }

  let records;
  try {
    records = await response.json();
  } catch {
    return Response.json({ items: [], count: 0, error: "Respons Kpoprs bukan JSON yang sah." }, { status: 502 });
  }
  if (!Array.isArray(records)) {
    return Response.json({ items: [], count: 0, error: "Format data media Kpoprs tidak sah." }, { status: 502 });
  }

  const items = records.flatMap((record) => {
    const sizes = record?.media_details?.sizes || {};
    const image = safeImage(
      record?.source_url ||
      sizes.medium_large?.source_url ||
      sizes.large?.source_url ||
      sizes.medium?.source_url
    );
    if (!image) return [];
    const title = typeof record?.title?.rendered === "string"
      ? record.title.rendered.replace(/<[^>]*>/g, "").trim() : "";
    return [{
      id: record.id,
      image,
      alt: record.alt_text || title || "Foto K-pop",
      title: title || record.alt_text || "Foto K-pop",
      source: typeof record.link === "string" && record.link.startsWith("https://")
        ? record.link : "https://dbkpop.com/",
      date: record.date || ""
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
