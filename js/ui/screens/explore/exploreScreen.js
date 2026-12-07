import { Router } from "../../navigation/routerState.js";
import { ScreenUtils } from "../../navigation/screen.js";
import { allowDpadRepeat, resetDpadRepeat } from "../../navigation/dpadRepeatThrottle.js";
import { Platform } from "../../../platform/index.js";
import { I18n } from "../../../i18n/index.js";
import { LayoutPreferences } from "../../../data/local/layoutPreferences.js";
import { watchedItemsRepository } from "../../../data/repository/watchedItemsRepository.js";
import {
  buildWatchedTitleIdSet,
  isTitleItemWatched,
  renderTitleWatchedBadge
} from "../../components/watchedTitleBadge.js";
import { renderLoadingIndicator } from "../../components/loadingIndicator.js";
import { focusWithoutAutoScroll } from "../../components/sidebarNavigation.js";
import { discoverTitles, fetchTmdbGenres } from "../../../core/tmdb/tmdbDiscover.js";
import { mapTmdbListItem } from "../collection/folderDetailScreenHelpers-03-set-tmdb-discover-param.js";
import { TMDB_API_KEY } from "../../../config.js";
import {
  fetchJson,
  getTmdbLanguage
} from "../collection/folderDetailScreenHelpers-02-build-fallback-streaming-sources.js";
import {
  escapeHtml,
  extractReleaseYear,
  groupNodesByOffsetTop,
  scrollNodeIntoContainerView,
  setContainerScrollTop
} from "../search/discoverScreen.js";
import { renderDiscoverRatingBadge } from "../search/discoverRatingBadge.js";

const INITIAL_WINDOW = 40;
const WINDOW_STEP = 20;
const WINDOW_AHEAD = 8;
const FILTER_DEBOUNCE_MS = 300;
const MIN_RATINGS = [null, 5, 6, 7, 8];
// TMDB has no erotic genre, only keywords: erotic, erotic movie, softcore,
// erotic comedy, erotic romance, eroticism, nymphomaniac, bdsm, unsimulated sex
// (IDs checked against TMDB 2026-12-08). The generic "sex" keyword is left out:
// it pulls in unrelated films (The 40 Year-Old Virgin, Public Enemies).
// ponytail: fixed IDs, switch to runtime /search/keyword if TMDB renumbers.
const EROTIC_KEYWORD_IDS = [256466, 190370, 155477, 302868, 298666, 1664, 9838, 158713, 282903];
// Kids: Family genre + US rating up to PG for movies, TMDB's Kids genre for series.
const KIDS_MOVIE_GENRE = 10751;
const KIDS_TV_GENRE = 10762;
// Erotic keywords on series are mostly anime/ecchi; leave Animation out.
const ANIMATION_GENRE = 16;
const MODES = ["browse", "top", "random"];
// Erotic titles get few votes; the default floor of 100 leaves ~75 films.
const EROTIC_MIN_VOTES = 20;
const MAX_RATINGS = [null, 6, 7, 8, 9];

const t = (key, fallback, params = {}) => I18n.t(key, params, { fallback });

// Genre names and titles follow the app language, not the TMDB enrichment setting.
function exploreLanguage() {
  const [lang, region] = String(I18n.getLocale?.() || "").split(/[-_]/);
  if (!lang) return getTmdbLanguage();
  return region ? `${lang.toLowerCase()}-${region.toUpperCase()}` : lang.toLowerCase();
}

function chip(action, label, { key, selected = false, extra = "" } = {}) {
  return `<button class="explore-chip focusable${selected ? " selected" : ""}" data-action="${action}" data-focus-key="${escapeHtml(key || action)}"${extra}>${escapeHtml(label)}</button>`;
}

export const ExploreScreen = {
  getRouteStateKey() {
    return "explore";
  },
  captureRouteState() {
    const {
      mediaType,
      genreIds,
      erotic,
      kids,
      minIdx,
      maxIdx,
      mode,
      items,
      page,
      totalPages,
      hasMore,
      renderLimit,
      focusKey
    } = this;
    return {
      mediaType,
      genreIds: [...genreIds],
      erotic,
      kids,
      minIdx,
      maxIdx,
      mode,
      items: [...items],
      page,
      totalPages,
      hasMore,
      renderLimit,
      focusKey,
      scrollTop: this.getScroller()?.scrollTop || 0
    };
  },

  async mount(_params = {}, navigationContext = {}) {
    this.container = document.getElementById("explore");
    if (!this.container) {
      // The app shell predates this route; create the screen host on demand.
      this.container = document.createElement("div");
      this.container.id = "explore";
      this.container.className = "screen";
      document.getElementById("discover")?.parentNode?.appendChild(this.container);
    }
    ScreenUtils.show(this.container);
    this.layoutPrefs = LayoutPreferences.get();
    this.reqToken = (this.reqToken || 0) + 1;
    this.mountId = (this.mountId || 0) + 1;
    this.mediaType = "movie";
    this.genreIds = [];
    this.erotic = false;
    this.kids = false;
    this.genres = [];
    this.minIdx = 0;
    this.maxIdx = 0;
    this.mode = "browse";
    this.items = [];
    this.page = 1;
    this.totalPages = 0;
    this.hasMore = false;
    this.renderLimit = INITIAL_WINDOW;
    this.loading = false;
    this.error = "";
    this.focusKey = "type";
    this.rows = null;
    this.watchedTitleIds = new Set();
    const snapshot = navigationContext?.isBackNavigation ? navigationContext?.restoredState : null;
    const restored = Boolean(snapshot?.items?.length);
    if (restored) {
      Object.assign(this, snapshot, {
        genreIds: [...snapshot.genreIds],
        items: [...snapshot.items]
      });
    }
    this.container.innerHTML = `
      <div class="home-shell search-screen-shell explore-shell">
        <main class="explore-main">
          <header class="seeall-header">
            <h2 class="seeall-title">${escapeHtml(t("explore_title", "Explore"))}</h2>
            <div class="seeall-subtitle" id="exploreSubtitle"></div>
          </header>
          <section class="explore-strip" id="exploreStrip"></section>
          <section class="seeall-grid discover-grid explore-grid" id="exploreGrid"></section>
          <div id="exploreStatus"></div>
        </main>
      </div>`;
    this.bindPointer();
    this.renderStrip();
    this.renderGrid();
    this.focusByKey(this.focusKey);
    if (restored) {
      // Center the restored card; the saved scrollTop can lag the focus.
      const focused = this.container.querySelector(".explore-card.focused");
      if (focused) {
        scrollNodeIntoContainerView(focused, this.getScroller(), {
          center: true,
          behavior: "auto"
        });
      } else {
        setContainerScrollTop(this.getScroller(), snapshot.scrollTop || 0, "auto");
      }
    }
    void this.refreshWatched();
    void this.loadGenres();
    if (!restored) {
      this.load();
    }
  },

  cleanup() {
    this.reqToken = (this.reqToken || 0) + 1;
    this.mountId = (this.mountId || 0) + 1;
    clearTimeout(this.debounceTimer);
    resetDpadRepeat(this);
    ScreenUtils.hide(this.container);
  },

  getScroller() {
    return this.container?.querySelector(".explore-main") || null;
  },

  async refreshWatched() {
    const mountId = this.mountId;
    const watched = await watchedItemsRepository.getAll(5000).catch(() => []);
    if (mountId === this.mountId) {
      this.watchedTitleIds = buildWatchedTitleIdSet(watched);
    }
  },

  async loadGenres() {
    const mountId = this.mountId;
    const type = this.mediaType;
    try {
      const genres = await fetchTmdbGenres(type, {
        apiKey: TMDB_API_KEY,
        language: exploreLanguage(),
        fetchJson
      });
      if (mountId === this.mountId && type === this.mediaType) {
        this.genres = genres;
        this.renderStrip();
      }
    } catch (error) {
      console.warn("explore: genres failed", error);
    }
  },

  // ---- rendering ----
  renderStrip() {
    const strip = this.container?.querySelector("#exploreStrip");
    if (!strip) return;
    const min = MIN_RATINGS[this.minIdx];
    const max = MAX_RATINGS[this.maxIdx];
    const any = t("explore_any", "Any");
    strip.innerHTML = `
      <div class="explore-strip-row">
        ${chip("exploreType", this.mediaType === "tv" ? t("type_series", "Series") : t("type_movie", "Movie"), { key: "type" })}
        ${chip("exploreMin", `${t("explore_min_rating", "Min ★")} ${min ? `${min}+` : any}`, { key: "min", selected: Boolean(min) })}
        ${chip("exploreMax", `${t("explore_max_rating", "Max ★")} ${max ? `≤${max}` : any}`, { key: "max", selected: Boolean(max) })}
        ${chip("exploreMode", { random: t("explore_mode_random", "Random"), top: t("explore_mode_top", "Most voted") }[this.mode] || t("explore_mode_browse", "Browse"), { key: "mode" })}
        ${this.mode === "random" ? chip("exploreShuffle", t("explore_shuffle", "Shuffle"), { key: "shuffle" }) : ""}
      </div>
      <div class="explore-strip-row explore-genres">
        ${this.genres
          // TMDB's own "Kids" series genre duplicates the Çocuk shortcut.
          .filter((genre) => !(this.mediaType === "tv" && genre.id === KIDS_TV_GENRE))
          .map((genre) => ({ name: genre.name, genre }))
          .concat(
            { name: t("explore_erotic", "Erotic"), action: "exploreErotic", on: this.erotic },
            { name: t("explore_kids", "Kids"), action: "exploreKids", on: this.kids }
          )
          // Alphabetical in the app language (Turkish: Ç, İ, Ş in place).
          .sort((a, b) => a.name.localeCompare(b.name, I18n.getLocale?.() || undefined))
          .map(({ name, genre, action, on }) =>
            genre
              ? chip("exploreGenre", name, {
                  key: `genre:${genre.id}`,
                  selected: this.genreIds.includes(genre.id),
                  extra: ` data-genre-id="${genre.id}"`
                })
              : chip(action, name, { key: action, selected: on })
          )
          .join("")}
      </div>`;
    ScreenUtils.indexFocusables(strip);
    this.rows = null;
    this.focusByKey(this.focusKey);
  },

  cardMarkup(items, offset = 0) {
    return items
      .map((item, i) => {
        const index = offset + i;
        // ponytail: poster ownership (tvArtworkLazyLoader vs own hydrator) pending F0 TV diagnosis; plain src + native lazy for now.
        return `
          <article class="discover-card explore-card seeall-card focusable" data-action="openDetail"
                   data-item-id="${escapeHtml(item.id)}" data-item-type="${escapeHtml(item.type || "movie")}"
                   data-item-title="${escapeHtml(item.name || "Untitled")}" data-poster-src="${escapeHtml(item.poster || "")}"
                   data-backdrop-src="${escapeHtml(item.background || "")}" data-focus-key="${escapeHtml(`item:${item.id}`)}"
                   data-item-index="${index}" tabindex="0">
            <div class="seeall-card-poster-wrap">
              ${item.poster ? `<img class="seeall-card-poster-image" src="${escapeHtml(item.poster)}" alt="" loading="lazy" decoding="async" />` : `<div class="seeall-card-poster placeholder"></div>`}
              ${isTitleItemWatched(item, this.watchedTitleIds) ? renderTitleWatchedBadge() : ""}
              ${renderDiscoverRatingBadge(item, this.layoutPrefs)}
            </div>
            ${
              this.layoutPrefs?.posterLabelsEnabled !== false
                ? `<div class="seeall-card-title">${escapeHtml(item.name || "Untitled")}</div><div class="seeall-card-year">${escapeHtml(extractReleaseYear(item))}</div>`
                : ""
            }
          </article>`;
      })
      .join("");
  },

  renderGrid() {
    const grid = this.container?.querySelector("#exploreGrid");
    if (!grid) return;
    grid.innerHTML = this.cardMarkup(this.items.slice(0, this.renderLimit));
    this.rows = null;
    this.renderStatus();
  },

  appendCards(from, to) {
    const grid = this.container?.querySelector("#exploreGrid");
    if (!grid || to <= from) return;
    grid.insertAdjacentHTML("beforeend", this.cardMarkup(this.items.slice(from, to), from));
    this.rows = null;
  },

  renderStatus() {
    const status = this.container?.querySelector("#exploreStatus");
    const subtitle = this.container?.querySelector("#exploreSubtitle");
    if (!status) return;
    if (subtitle)
      subtitle.textContent = this.items.length
        ? t("explore_count", "{{count}} titles", { count: this.items.length })
        : "";
    if (this.loading) {
      status.innerHTML = `<div class="seeall-loading">${renderLoadingIndicator()}<span>${escapeHtml(t("discover_loading", "Loading..."))}</span></div>`;
    } else if (this.error) {
      status.innerHTML = `<div class="seeall-empty">${escapeHtml(this.error)}</div>`;
    } else if (!this.items.length) {
      status.innerHTML = `<div class="seeall-empty">${escapeHtml(t("explore_empty", "No titles match these filters"))}</div>`;
    } else {
      status.innerHTML = "";
    }
  },

  // ---- data ----
  scheduleLoad() {
    clearTimeout(this.debounceTimer);
    this.reqToken += 1; // drop in-flight responses immediately
    this.debounceTimer = setTimeout(() => this.load(), FILTER_DEBOUNCE_MS);
  },

  request(page) {
    return discoverTitles({
      mediaType: this.mediaType,
      genreIds: this.kids
        ? [
            ...new Set([
              ...this.genreIds,
              this.mediaType === "tv" ? KIDS_TV_GENRE : KIDS_MOVIE_GENRE
            ])
          ]
        : this.genreIds,
      certificationLte: this.kids ? "PG" : "",
      withoutGenreIds: this.erotic ? [ANIMATION_GENRE] : [],
      keywordIds: this.erotic ? EROTIC_KEYWORD_IDS : [],
      ...(this.erotic ? { minVotes: EROTIC_MIN_VOTES } : {}),
      ratingMin: MIN_RATINGS[this.minIdx],
      ratingMax: MAX_RATINGS[this.maxIdx],
      mode: this.mode,
      page,
      apiKey: TMDB_API_KEY,
      language: exploreLanguage(),
      fetchJson,
      mapItem: mapTmdbListItem
    });
  },

  async load() {
    const token = ++this.reqToken;
    this.loading = true;
    this.error = "";
    this.items = [];
    this.page = 1;
    this.hasMore = false;
    this.renderLimit = INITIAL_WINDOW;
    this.renderGrid();
    try {
      const result = await this.request(1);
      if (token !== this.reqToken) return;
      Object.assign(this, {
        items: result.items,
        page: result.page,
        totalPages: result.totalPages,
        hasMore: result.hasMore
      });
    } catch (error) {
      if (token !== this.reqToken) return;
      this.error = /not configured/i.test(error?.message)
        ? t("explore_no_tmdb", "TMDB key is missing in this build.")
        : t("explore_error", "Could not load titles");
      console.warn("explore: load failed", error);
    }
    this.loading = false;
    this.renderGrid();
  },

  async loadMore() {
    if (this.loading || !this.hasMore || this.mode === "random") return;
    const token = this.reqToken;
    this.loading = true;
    this.renderStatus();
    try {
      const result = await this.request(this.page + 1);
      if (token !== this.reqToken) return;
      const seen = new Set(this.items.map((item) => item.id));
      this.items = this.items.concat(result.items.filter((item) => !seen.has(item.id)));
      Object.assign(this, { page: result.page, hasMore: result.hasMore });
    } catch (_error) {
      if (token !== this.reqToken) return;
      this.hasMore = false;
    }
    this.loading = false;
    this.renderStatus();
    this.growWindow();
  },

  growWindow() {
    const rendered = this.container?.querySelectorAll(".explore-card").length || 0;
    const next = Math.min(this.items.length, rendered + WINDOW_STEP);
    if (next <= rendered) return;
    this.renderLimit = next;
    this.appendCards(rendered, next);
  },

  maybeExpand(node) {
    const index = Number(node?.dataset?.itemIndex);
    const rendered = this.container?.querySelectorAll(".explore-card").length || 0;
    if (!Number.isFinite(index) || index < rendered - WINDOW_AHEAD) return;
    if (rendered < this.items.length) {
      this.growWindow();
    } else {
      void this.loadMore();
    }
  },

  // ---- focus / navigation ----
  focusNode(node) {
    if (!node) return false;
    this.container
      .querySelectorAll(".focusable.focused")
      .forEach((n) => n !== node && n.classList.remove("focused"));
    node.classList.add("focused");
    this.focusKey = node.dataset.focusKey || this.focusKey;
    focusWithoutAutoScroll(node);
    const scroller = this.getScroller();
    if (this.getRows()[0]?.includes(node)) {
      setContainerScrollTop(scroller, 0, "auto");
    } else {
      scrollNodeIntoContainerView(node, scroller, { padding: 20, behavior: "auto" });
    }
    this.maybeExpand(node);
    return true;
  },

  focusByKey(key) {
    const nodes = Array.from(this.container?.querySelectorAll(".focusable") || []);
    const target = nodes.find((node) => node.dataset.focusKey === key) || nodes[0];
    if (!target) return false;
    this.container
      .querySelectorAll(".focusable.focused")
      .forEach((n) => n.classList.remove("focused"));
    target.classList.add("focused");
    focusWithoutAutoScroll(target);
    return true;
  },

  getRows() {
    if (!this.rows) {
      const nodes = Array.from(this.container.querySelectorAll(".focusable"));
      this.rows = groupNodesByOffsetTop(nodes).map((row) =>
        row.sort((a, b) => a.offsetLeft - b.offsetLeft)
      );
    }
    return this.rows;
  },

  move(direction) {
    const current = this.container.querySelector(".focusable.focused");
    const rows = this.getRows();
    const rowIndex = rows.findIndex((row) => row.includes(current));
    if (!current || rowIndex < 0) return this.focusByKey(this.focusKey);
    if (direction === "left" || direction === "right") {
      const col = rows[rowIndex].indexOf(current) + (direction === "left" ? -1 : 1);
      return this.focusNode(rows[rowIndex][col]) || true;
    }
    const target = rows[rowIndex + (direction === "up" ? -1 : 1)];
    if (!target) return true;
    const center = (n) => n.offsetLeft + n.offsetWidth / 2;
    const from = center(current);
    return this.focusNode(
      target.reduce((best, n) =>
        Math.abs(center(n) - from) < Math.abs(center(best) - from) ? n : best
      )
    );
  },

  // ---- actions ----
  activate(node) {
    const action = node?.dataset?.action;
    if (action === "openDetail") {
      Router.navigate("detail", {
        itemId: node.dataset.itemId,
        itemType: node.dataset.itemType || "movie",
        fallbackTitle: node.dataset.itemTitle || "Untitled",
        fallbackPoster: node.dataset.posterSrc || "",
        fallbackBackground: node.dataset.backdropSrc || "",
        addonBaseUrl: "",
        addonId: "",
        addonName: "",
        catalogType: node.dataset.itemType || "movie"
      });
      return;
    }
    if (action === "exploreType") {
      this.mediaType = this.mediaType === "tv" ? "movie" : "tv";
      this.genreIds = [];
      this.genres = [];
      void this.loadGenres();
    } else if (action === "exploreGenre") {
      const id = Number(node.dataset.genreId);
      this.genreIds = this.genreIds.includes(id)
        ? this.genreIds.filter((g) => g !== id)
        : [...this.genreIds, id];
    } else if (action === "exploreErotic") {
      this.erotic = !this.erotic;
      if (this.erotic) this.kids = false; // never mix the two
    } else if (action === "exploreKids") {
      this.kids = !this.kids;
      if (this.kids) this.erotic = false;
    } else if (action === "exploreMin") {
      this.minIdx = (this.minIdx + 1) % MIN_RATINGS.length;
      // Keep the range possible: drop a max below the new min.
      if (MAX_RATINGS[this.maxIdx] && MAX_RATINGS[this.maxIdx] < MIN_RATINGS[this.minIdx])
        this.maxIdx = 0;
    } else if (action === "exploreMax") {
      this.maxIdx = (this.maxIdx + 1) % MAX_RATINGS.length;
      if (MAX_RATINGS[this.maxIdx] && MAX_RATINGS[this.maxIdx] < MIN_RATINGS[this.minIdx])
        this.minIdx = 0;
    } else if (action === "exploreMode") {
      this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    } else if (action === "exploreShuffle") {
      this.load();
      return;
    } else {
      return;
    }
    this.focusKey = node.dataset.focusKey || this.focusKey;
    this.renderStrip();
    this.scheduleLoad();
  },

  bindPointer() {
    this.container.onclick = (event) => {
      const node = event.target?.closest?.(".focusable");
      if (!node || !this.container.contains(node)) return;
      this.focusKey = node.dataset.focusKey || this.focusKey;
      this.activate(node);
    };
  },

  onKeyDown(event) {
    if (Platform.isBackEvent(event)) {
      event?.preventDefault?.();
      void Router.back();
      return;
    }
    const code = Number(event?.keyCode || 0);
    const direction = { 37: "left", 38: "up", 39: "right", 40: "down" }[code];
    if (direction) {
      event?.preventDefault?.();
      if (allowDpadRepeat(this, event, { horizontalMs: 80, verticalMs: 112 })) {
        this.move(direction);
      }
      return;
    }
    if (code === 13) {
      event?.preventDefault?.();
      this.activate(this.container.querySelector(".focusable.focused"));
    }
  },

  onKeyUp(event) {
    if ([37, 38, 39, 40].includes(Number(event?.keyCode || 0))) {
      resetDpadRepeat(this);
    }
  }
};
