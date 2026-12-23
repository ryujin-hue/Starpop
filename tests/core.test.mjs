import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../core.js");

test("rarity odds keep N 70%, R 20%, SR 8%, SSR 2%", () => {
  assert.deepEqual(core.RARITY_ODDS, { N: 70, R: 20, SR: 8, SSR: 2 });
  assert.equal(core.rollRarity(() => 0), "SSR");
  assert.equal(core.rollRarity(() => 0.0199), "SSR");
  assert.equal(core.rollRarity(() => 0.02), "SR");
  assert.equal(core.rollRarity(() => 0.0999), "SR");
  assert.equal(core.rollRarity(() => 0.1), "R");
  assert.equal(core.rollRarity(() => 0.2999), "R");
  assert.equal(core.rollRarity(() => 0.3), "N");
  assert.equal(core.rollRarity(() => 0.9999), "N");
});

test("rarity distribution matches odds over a large sample", () => {
  let seed = 123456789;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const counts = { N: 0, R: 0, SR: 0, SSR: 0 };
  const total = 200000;
  for (let i = 0; i < total; i += 1) counts[core.rollRarity(random)] += 1;
  for (const rarity of core.RARITIES) {
    const expected = (core.RARITY_ODDS[rarity] / 100) * total;
    const diff = Math.abs(counts[rarity] - expected) / expected;
    assert.ok(diff < 0.06, `${rarity} distribution drifted by ${(diff * 100).toFixed(2)}%`);
  }
});

test("normalizeItem reads Kpoprs proxy items and raw media records", () => {
  const fromProxy = core.normalizeItem({
    id: "42",
    image: "https://cdn.example.com/card.jpg",
    title: "IVE — Yujin",
    alt: "Yujin photocard",
    source: "https://dbkpop.com/?p=42",
    date: "2026-01-02T03:04:05"
  });
  assert.deepEqual(fromProxy, {
    id: "42",
    image: "https://cdn.example.com/card.jpg",
    title: "IVE — Yujin",
    alt: "Yujin photocard",
    source: "https://dbkpop.com/?p=42",
    date: "2026-01-02T03:04:05"
  });

  const fromRaw = core.normalizeItem({
    id: 7,
    source_url: "http://img.example.com/a.jpg",
    title: { rendered: "NewJeans <em>Hanni</em>" },
    link: "https://dbkpop.com/p/7"
  });
  assert.equal(fromRaw.image, "https://img.example.com/a.jpg");
  assert.equal(fromRaw.title, "NewJeans Hanni");
  assert.equal(fromRaw.source, "https://dbkpop.com/p/7");

  assert.equal(core.normalizeItem({ id: 1, image: "javascript:alert(1)" }), null);
  assert.equal(core.normalizeItem({ id: 1 }), null);
  assert.equal(core.normalizeItem(null), null);
});

test("sanitizePool dedupes and drops invalid entries", () => {
  const pool = core.sanitizePool(
    [
      { id: "a", image: "https://example.com/a.jpg", title: "A" },
      { id: "a", image: "https://example.com/a2.jpg", title: "A2" },
      { id: "b", image: "not-a-url", title: "B" },
      { id: "c", image: "https://example.com/c.jpg", title: "" }
    ],
    500
  );
  assert.equal(pool.length, 2);
  assert.equal(pool[0].title, "A");
  assert.equal(pool[1].title, "K-pop Photocard");
});

test("sanitizeCollection keeps existing saves and clamps counts", () => {
  const collection = core.sanitizeCollection([
    {
      id: "sp1",
      image: "https://example.com/1.jpg",
      title: "Card One",
      rarity: "SSR",
      count: 3,
      lastPulled: 500
    },
    {
      id: "sp2",
      image: "https://example.com/2.jpg",
      title: "Card Two",
      rarity: "UNKNOWN",
      count: 0,
      firstPulled: 100,
      lastPulled: 200
    },
    { id: "bad", image: "javascript:alert(1)", title: "Bad" }
  ]);
  assert.equal(collection.length, 2);
  assert.equal(collection[0].rarity, "SSR");
  assert.equal(collection[0].count, 3);
  assert.equal(collection[0].firstPulled, 500);
  assert.equal(collection[1].rarity, "N");
  assert.equal(collection[1].count, 1);
  assert.equal(collection[1].firstPulled, 100);
});

test("computeStats totals cards, unique cards, duplicates and rarity breakdown", () => {
  const stats = core.computeStats([
    { id: "a", rarity: "SSR", count: 3 },
    { id: "b", rarity: "N", count: 1 },
    { id: "c", rarity: "SR", count: 2 }
  ]);
  assert.equal(stats.total, 6);
  assert.equal(stats.unique, 3);
  assert.equal(stats.duplicates, 3);
  assert.deepEqual(stats.rarityCounts, { N: 1, R: 0, SR: 1, SSR: 1 });
  assert.deepEqual(stats.copyCounts, { N: 1, R: 0, SR: 2, SSR: 3 });
});

test("filterCollection searches, filters and sorts", () => {
  const cards = [
    { id: "a", title: "IVE Yujin", alt: "Yujin", rarity: "R", count: 4, lastPulled: 300, firstPulled: 100 },
    { id: "b", title: "aespa Karina", alt: "Karina", rarity: "SSR", count: 1, lastPulled: 200, firstPulled: 200 },
    { id: "c", title: "NewJeans Hanni", alt: "Hanni", rarity: "N", count: 2, lastPulled: 100, firstPulled: 100 }
  ];
  assert.deepEqual(core.filterCollection(cards, { sort: "recent" }).map((c) => c.id), ["a", "b", "c"]);
  assert.deepEqual(core.filterCollection(cards, { sort: "oldest" }).map((c) => c.id), ["a", "c", "b"]);
  assert.deepEqual(core.filterCollection(cards, { sort: "name" }).map((c) => c.id), ["b", "a", "c"]);
  assert.deepEqual(core.filterCollection(cards, { sort: "rarity" }).map((c) => c.id), ["b", "a", "c"]);
  assert.deepEqual(core.filterCollection(cards, { sort: "duplicates" }).map((c) => c.id), ["a", "c", "b"]);
  assert.deepEqual(core.filterCollection(cards, { query: "karina" }).map((c) => c.id), ["b"]);
  assert.deepEqual(core.filterCollection(cards, { rarity: "SSR" }).map((c) => c.id), ["b"]);
  assert.deepEqual(core.filterCollection(cards, { rarity: "SR" }), []);
  assert.equal(core.filterCollection(cards, { query: "ive", rarity: "N" }).length, 0);
});

test("sanitizeHistory drops corrupt entries and keeps pull results", () => {
  const history = core.sanitizeHistory([
    { time: 0, amount: 1, results: [] },
    { time: 1000, amount: 2, results: [{ id: "x", title: "X", image: "https://example.com/x.jpg", rarity: "SR" }] },
    { time: "bad", amount: 1, results: [{ id: "y", image: "https://example.com/y.jpg" }] },
    { time: 2000, amount: 1, results: [{ id: "z", title: "Z", image: "https://example.com/z.jpg", rarity: "WEIRD" }] }
  ]);
  assert.equal(history.length, 2);
  assert.equal(history[0].time, 1000);
  assert.equal(history[0].results[0].rarity, "SR");
  assert.equal(history[1].results[0].rarity, "N");
});

test("bestRarity, hostOf and date formatting behave safely", () => {
  assert.equal(core.bestRarity([{ rarity: "N" }, { rarity: "SR" }, { rarity: "R" }]), "SR");
  assert.equal(core.bestRarity([{ rarity: "SSR" }, { rarity: "SR" }]), "SSR");
  assert.equal(core.bestRarity([]), "N");
  assert.equal(core.hostOf("https://www.dbkpop.com/article"), "dbkpop.com");
  assert.equal(core.hostOf("not a url"), "");
  assert.equal(core.formatDateTime("not a date"), "");
  assert.equal(core.formatDate(""), "");
  assert.ok(core.formatDateTime(1700000000000).length > 0);
});
