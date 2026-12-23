const UPSTREAM = "https://dbkpop.com/wp-json/wp/v2/media";

function secureImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    // Upgrade DBKPOP's own legacy HTTP media URLs to HTTPS to avoid mixed-content blocking.
    if (url.protocol === "http:" && url.hostname === "dbkpop.com") url.protocol = "https:";
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export async function onRequest({ request }) {
  const url = new URL(request.url);
  const requested = Number(url.searchParams.get("per_page") || 50);
  const pageRequested = Number(url.searchParams.get("page") || 1);
  const perPage = Number.isFinite(requested) ? Math.min(50, Math.max(1, requested)) : 50;
  const page = Number.isFinite(pageRequested) ? Math.max(1, pageRequested) : 1;
  const upstream = new URL(UPSTREAM);
  upstream.searchParams.set("per_page", String(perPage));
  upstream.searchParams.set("page", String(page));
  upstream.searchParams.set("media_type", "image");
  upstream.searchParams.set("_fields", "id,source_url,alt_text,link,mime_type,media_details");

  let response;
  try {
    response = await fetch(upstream.toString(), {
      headers: { "Accept": "application/json", "User-Agent": "Kpoprs/0.1 (+read-only API adapter)" },
      cf: { cacheTtl: 900, cacheEverything: true }
    });
  } catch {
    return Response.json({ items: [], count: 0, error: "Tidak dapat menyambung ke API media DBKPOP." }, { status: 502 });
  }
  if (!response.ok) {
    return Response.json({ items: [], count: 0, error: `DBKPOP memulangkan HTTP ${response.status}.` }, {
      status: response.status === 429 ? 429 : 502,
      headers: { "Cache-Control": "no-store" }
    });
  }

  let records;
  try { records = await response.json(); }
  catch {
    return Response.json({ items: [], count: 0, error: "Respons API media bukan JSON yang sah." }, { status: 502 });
  }

  const items = Array.isArray(records) ? records.flatMap((record) => {
    const sizes = record?.media_details?.sizes || {};
    if (record?.mime_type && !String(record.mime_type).startsWith("image/")) return [];
    const image = secureImageUrl(
      record?.source_url ||
      sizes.medium_large?.source_url ||
      sizes.large?.source_url ||
      sizes.medium?.source_url ||
      record?.guid?.rendered
    );
    if (!image) return [];
    const source = typeof record?.link === "string" && record.link.startsWith("https://")
      ? record.link : "https://dbkpop.com/";
    const rawTitle = record?.title?.rendered;
    const title = typeof rawTitle === "string" ? rawTitle.replace(/<[^>]*>/g, "") : "";
    return [{ image, alt: record?.alt_text || title || "Foto K-pop dari DBKPOP", source }];
  }) : [];

  return Response.json({
    items,
    count: items.length,
    page,
    attribution: "DBKPOP melalui struktur endpoint awam Kpoprs; imej kekal di hos asal."
  }, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=900" }
  });
}
