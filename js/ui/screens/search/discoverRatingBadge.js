import { showHomeRatings } from "../../../core/util/imdbRatingVisibility.js";

// Same badge Home uses (.home-poster-rating), one decimal. Empty when the item
// has no rating or the user hides home ratings.
export function renderDiscoverRatingBadge(item, layoutPrefs) {
  const rating = Number.parseFloat(item?.imdbRating);
  if (
    !Number.isFinite(rating) ||
    rating <= 0 ||
    !showHomeRatings(layoutPrefs?.homeImdbRatingsVisibility)
  ) {
    return "";
  }
  return `<div class="home-poster-rating" aria-hidden="true">★ ${rating.toFixed(1)}</div>`;
}
