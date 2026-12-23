const UPSTREAM = "https://dbkpop.com/wp-json/wp/v2/media";

export async function onRequest({ request }) {
  const url = new URL(request.url);
  const requested = Number(url.searchParams.get("per_page") || 50);
  const perPage = Number.isFinite(requested) ? Math.min(50, Math.max(1, requested)) : 50;
  const upstream = new URL(UPSTREAM);
  upstream.searchParams.set("per_page", String(perPage));
  upstream.searchParams.set("page", "1");
  upstream.searchParams.set("_embed", "1");

  let response;
  try {
    response = await fetch(upstream.toString(), {
      headers: { "Accept": "application/json", "User-Agent": "STARPOP-Kpoprs-ReadOnly/1.0" },
      cf: { cacheTtl: 900, cacheEverything: true }
    });
  } catch {
    return Response.json({ items: [], error: "Sumber media tidak dapat dicapai." }, { status: 502 });
  }
  if (!response.ok) {
    return Response.json({ items: [], error: "Sumber media menolak permintaan." }, {
      status: response.status === 429 ? 429 : 502,
      headers: { "Cache-Control": "no-store" }
    });
  }

  let records;
  try { records = await response.json(); }
  catch { return Response.json({ items: [], error: "Respons media tidak sah." }, { status: 502 }); }

  const items = Array.isArray(records) ? records.flatMap((record) => {
    const details = record?.media_details?.sizes || {};
    const image = details.medium_large?.source_url || details.large?.source_url || record?.source_url;
    if (typeof image !== "string" || !image.startsWith("https://")) return [];
    const source = typeof record.link === "string" && record.link.startsWith("https://")
      ? record.link : "https://dbkpop.com/";
    const title = typeof record?.title?.rendered === "string" ? record.title.rendered.replace(/<[^>]*>/g, "") : "";
    return [{ image, alt: record.alt_text || title || "Foto K-pop dari DBKPOP", source }];
  }) : [];

  return Response.json({ items, attribution: "DBKPOP; imej kekal di hos asal." }, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=900" }
  });
}
