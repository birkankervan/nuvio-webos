// Pure TMDB /discover helpers. No storage/DOM imports so node tests can load
// it; callers inject apiKey/language/fetchJson/mapItem (see exploreScreen.js).

const TMDB_API_URL = "https://api.themoviedb.org/3";
const TMDB_MAX_PAGE = 500;
const genreCache = new Map();

export function setTmdbDiscoverParam(params, key, value) {
  if (value == null || value === "") {
    return;
  }
  params.set(key, String(value));
}

export function applyTmdbDiscoverFilters(params, filters = {}, mediaType = "movie") {
  const isTv = String(mediaType || "").toLowerCase() === "tv";
  setTmdbDiscoverParam(params, "with_genres", filters.withGenres);
  setTmdbDiscoverParam(params, "without_genres", filters.withoutGenres);
  setTmdbDiscoverParam(
    params,
    isTv ? "first_air_date.gte" : "primary_release_date.gte",
    filters.releaseDateGte
  );
  setTmdbDiscoverParam(
    params,
    isTv ? "first_air_date.lte" : "primary_release_date.lte",
    filters.releaseDateLte
  );
  setTmdbDiscoverParam(params, "vote_average.gte", filters.voteAverageGte);
  setTmdbDiscoverParam(params, "vote_average.lte", filters.voteAverageLte);
  setTmdbDiscoverParam(params, "vote_count.gte", filters.voteCountGte);
  setTmdbDiscoverParam(params, "with_original_language", filters.withOriginalLanguage);
  setTmdbDiscoverParam(params, "with_origin_country", filters.withOriginCountry);
  setTmdbDiscoverParam(params, "with_keywords", filters.withKeywords);
  setTmdbDiscoverParam(params, "without_keywords", filters.withoutKeywords);
  setTmdbDiscoverParam(params, "with_companies", filters.withCompanies);
  setTmdbDiscoverParam(params, "without_companies", filters.withoutCompanies);
  if (isTv) {
    setTmdbDiscoverParam(params, "with_networks", filters.withNetworks);
  }
  if (Number.isFinite(Number(filters.year)) && Number(filters.year) > 0) {
    params.set(isTv ? "first_air_date_year" : "year", String(Math.trunc(Number(filters.year))));
  }
  if (filters.withWatchProviders || filters.withoutWatchProviders) {
    setTmdbDiscoverParam(params, "watch_region", filters.watchRegion || "US");
  }
  if (filters.withWatchProviders) {
    setTmdbDiscoverParam(params, "with_watch_providers", filters.withWatchProviders);
    setTmdbDiscoverParam(params, "with_watch_monetization_types", "flatrate|free|ads|rent|buy");
  }
  setTmdbDiscoverParam(params, "without_watch_providers", filters.withoutWatchProviders);
}

function requireKey(apiKey) {
  if (!apiKey) {
    throw new Error("TMDB is not configured");
  }
}

export async function fetchTmdbGenres(mediaType, { apiKey, language = "en-US", fetchJson } = {}) {
  requireKey(apiKey);
  const type = mediaType === "tv" ? "tv" : "movie";
  const cacheKey = `${type}:${language}`;
  if (!genreCache.has(cacheKey)) {
    const url = `${TMDB_API_URL}/genre/${type}/list?api_key=${encodeURIComponent(apiKey)}&language=${encodeURIComponent(language)}`;
    const request = fetchJson(url).then(({ payload }) =>
      (Array.isArray(payload?.genres) ? payload.genres : []).filter(
        (genre) => genre?.id && genre?.name
      )
    );
    genreCache.set(cacheKey, request);
    // Do not cache failures.
    request.catch(() => genreCache.delete(cacheKey));
  }
  return genreCache.get(cacheKey);
}

export function resetTmdbGenreCacheForTests() {
  genreCache.clear();
}

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export async function discoverTitles({
  mediaType = "movie",
  genreIds = [],
  keywordIds = [],
  withoutGenreIds = [],
  certificationLte = "",
  ratingMin = null,
  ratingMax = null,
  minVotes = 100,
  mode = "browse",
  page = 1,
  random = Math.random,
  apiKey,
  language = "en-US",
  fetchJson,
  mapItem
} = {}) {
  requireKey(apiKey);
  const type = mediaType === "tv" ? "tv" : "movie";
  const buildUrl = (pageNumber) => {
    const params = new URLSearchParams({
      api_key: apiKey,
      language,
      page: String(pageNumber),
      // "top" = most voted, which surfaces well-known older titles.
      sort_by: mode === "top" ? "vote_count.desc" : "popularity.desc",
      include_adult: "false"
    });
    applyTmdbDiscoverFilters(
      params,
      {
        // Comma = AND across genres.
        withGenres: Array.isArray(genreIds) && genreIds.length ? genreIds.join(",") : "",
        voteAverageGte: ratingMin,
        voteAverageLte: ratingMax,
        withoutGenres:
          Array.isArray(withoutGenreIds) && withoutGenreIds.length ? withoutGenreIds.join(",") : "",
        voteCountGte: minVotes,
        // Pipe = OR across keywords.
        withKeywords: Array.isArray(keywordIds) && keywordIds.length ? keywordIds.join("|") : ""
      },
      type
    );
    // US certification is the only one TMDB rates consistently; movies only.
    if (certificationLte && type === "movie") {
      params.set("certification_country", "US");
      params.set("certification.lte", certificationLte);
    }
    return `${TMDB_API_URL}/discover/${type}?${params.toString()}`;
  };
  const load = async (pageNumber) => (await fetchJson(buildUrl(pageNumber))).payload || {};

  let payload = await load(mode === "random" ? 1 : page);
  const totalPages = Math.min(Math.max(Number(payload.total_pages) || 0, 0), TMDB_MAX_PAGE);
  let pageUsed = Number(payload.page) || 1;
  if (mode === "random" && totalPages > 1) {
    const picked = Math.min(totalPages, Math.floor(random() * totalPages) + 1);
    if (picked !== 1) {
      payload = await load(picked);
    }
    pageUsed = picked;
  }
  const items = (Array.isArray(payload.results) ? payload.results : [])
    .map((row) => mapItem(row, type))
    .filter(Boolean);
  return {
    items: mode === "random" ? shuffle(items, random) : items,
    page: pageUsed,
    totalPages,
    hasMore: mode === "random" ? false : pageUsed < totalPages
  };
}
