import assert from "node:assert/strict";
import test from "node:test";

import { discoverTitles, fetchTmdbGenres, resetTmdbGenreCacheForTests } from "./tmdbDiscover.js";

const mapItem = (row) => (row?.id ? { id: `tmdb:${row.id}` } : null);

function stub(pages) {
  const urls = [];
  const fetchJson = async (url) => {
    urls.push(new URL(url));
    const page = Number(new URL(url).searchParams.get("page"));
    return { payload: pages(page) };
  };
  return { urls, fetchJson };
}

const base = { apiKey: "k", mapItem };

test("browse builds discover URL with filters and defaults", async () => {
  const { urls, fetchJson } = stub((page) => ({
    page,
    total_pages: 3,
    results: [{ id: 1 }, { id: 2 }]
  }));
  const out = await discoverTitles({
    ...base,
    fetchJson,
    mediaType: "tv",
    genreIds: [18, 35],
    ratingMin: 7,
    ratingMax: 9,
    page: 2
  });
  const p = urls[0].searchParams;
  assert.equal(urls[0].pathname, "/3/discover/tv");
  assert.equal(p.get("with_genres"), "18,35");
  assert.equal(p.get("vote_average.gte"), "7");
  assert.equal(p.get("vote_average.lte"), "9");
  assert.equal(p.get("vote_count.gte"), "100");
  assert.equal(p.get("include_adult"), "false");
  assert.equal(p.get("sort_by"), "popularity.desc");
  assert.equal(p.get("page"), "2");
  assert.deepEqual(
    out.items.map((i) => i.id),
    ["tmdb:1", "tmdb:2"]
  );
  assert.equal(out.hasMore, true);
});

test("empty filters omit genre/rating params", async () => {
  const { urls, fetchJson } = stub(() => ({ page: 1, total_pages: 1, results: [] }));
  const out = await discoverTitles({ ...base, fetchJson });
  assert.equal(urls[0].searchParams.has("with_genres"), false);
  assert.equal(urls[0].searchParams.has("vote_average.gte"), false);
  assert.deepEqual(out, { items: [], page: 1, totalPages: 1, hasMore: false });
});

test("random page is bounded by 500 and shuffled deterministically", async () => {
  const { urls, fetchJson } = stub((page) => ({
    page,
    total_pages: 9000,
    results: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]
  }));
  const out = await discoverTitles({ ...base, fetchJson, mode: "random", random: () => 0.999999 });
  assert.equal(urls.length, 2);
  assert.equal(urls[0].searchParams.get("page"), "1");
  assert.equal(urls[1].searchParams.get("page"), "500");
  assert.equal(out.page, 500);
  assert.equal(out.totalPages, 500);
  // random()~1 => j = i each step => order unchanged; random()=0 rotates.
  assert.deepEqual(
    out.items.map((i) => i.id),
    ["tmdb:1", "tmdb:2", "tmdb:3", "tmdb:4"]
  );
  const zero = await discoverTitles({ ...base, fetchJson, mode: "random", random: () => 0 });
  assert.equal(zero.page, 1);
  assert.deepEqual(
    zero.items.map((i) => i.id),
    ["tmdb:2", "tmdb:3", "tmdb:4", "tmdb:1"]
  );
});

test("random picking page 1 reuses the first response", async () => {
  const { urls, fetchJson } = stub((page) => ({ page, total_pages: 10, results: [{ id: 5 }] }));
  await discoverTitles({ ...base, fetchJson, mode: "random", random: () => 0 });
  assert.equal(urls.length, 1);
});

test("missing API key throws", async () => {
  await assert.rejects(
    () => discoverTitles({ mapItem, fetchJson: async () => ({}) }),
    /TMDB is not configured/
  );
});

test("genres are cached per type+language", async () => {
  resetTmdbGenreCacheForTests();
  let calls = 0;
  const fetchJson = async () => {
    calls += 1;
    return { payload: { genres: [{ id: 28, name: "Action" }, { id: 0 }] } };
  };
  const a = await fetchTmdbGenres("movie", { apiKey: "k", language: "en-US", fetchJson });
  await fetchTmdbGenres("movie", { apiKey: "k", language: "en-US", fetchJson });
  await fetchTmdbGenres("tv", { apiKey: "k", language: "en-US", fetchJson });
  assert.deepEqual(a, [{ id: 28, name: "Action" }]);
  assert.equal(calls, 2);
});

test("keywords are OR-joined and keep adult content off", async () => {
  const { urls, fetchJson } = stub((page) => ({ page, total_pages: 1, results: [] }));
  await discoverTitles({ ...base, fetchJson, keywordIds: [256466, 190370], minVotes: 20 });
  const p = urls[0].searchParams;
  assert.equal(p.get("with_keywords"), "256466|190370");
  assert.equal(p.get("vote_count.gte"), "20");
  assert.equal(p.get("include_adult"), "false");
  assert.equal(p.get("with_genres"), null);
});

test("top mode sorts by vote count and still paginates", async () => {
  const { urls, fetchJson } = stub((page) => ({ page, total_pages: 2, results: [{ id: 1 }] }));
  const out = await discoverTitles({ ...base, fetchJson, mode: "top" });
  assert.equal(urls[0].searchParams.get("sort_by"), "vote_count.desc");
  assert.equal(out.hasMore, true);
});

test("kids certification applies to movies only", async () => {
  const movie = stub((page) => ({ page, total_pages: 1, results: [] }));
  await discoverTitles({ ...base, fetchJson: movie.fetchJson, certificationLte: "PG" });
  assert.equal(movie.urls[0].searchParams.get("certification.lte"), "PG");
  assert.equal(movie.urls[0].searchParams.get("certification_country"), "US");
  const tv = stub((page) => ({ page, total_pages: 1, results: [] }));
  await discoverTitles({
    ...base,
    fetchJson: tv.fetchJson,
    mediaType: "tv",
    certificationLte: "PG"
  });
  assert.equal(tv.urls[0].searchParams.get("certification.lte"), null);
});

test("excluded genres become without_genres", async () => {
  const { urls, fetchJson } = stub((page) => ({ page, total_pages: 1, results: [] }));
  await discoverTitles({ ...base, fetchJson, withoutGenreIds: [16] });
  assert.equal(urls[0].searchParams.get("without_genres"), "16");
});
