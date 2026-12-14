import { LISTING_PAGE_MAX } from "../../../channels/listing.reader.js";
import {
  assertListingPage,
  assertListingPriceRange,
  InvalidListingPageError,
  InvalidListingPriceRangeError,
} from "../listing-errors.js";

describe("assertListingPage — les bornes d'une page", () => {
  it("accepte la première page et la plus grande", () => {
    expect(() => assertListingPage({ offset: 0, limit: 1 })).not.toThrow();
    expect(() => assertListingPage({ offset: 40, limit: LISTING_PAGE_MAX })).not.toThrow();
  });

  it.each([
    { offset: -1, limit: 10 },
    { offset: 0.5, limit: 10 },
    { offset: 0, limit: 0 },
    { offset: 0, limit: LISTING_PAGE_MAX + 1 },
    { offset: 0, limit: 2.5 },
    { offset: Number.NaN, limit: 10 },
    { offset: Number.POSITIVE_INFINITY, limit: 10 },
    { offset: 0, limit: Number.NaN },
    { offset: 0, limit: Number.POSITIVE_INFINITY },
    { offset: -0.5, limit: 10 },
  ])("refuse $offset / $limit", (page) => {
    expect(() => assertListingPage(page)).toThrow(InvalidListingPageError);
  });
});

describe("assertListingPriceRange", () => {
  const range = (minPriceCents: number | null, maxPriceCents: number | null) => ({
    minPriceCents,
    maxPriceCents,
  });

  it("accepte une fourchette ouverte, un seul bord, 0..0 et min = max", () => {
    for (const ok of [
      range(null, null),
      range(0, null),
      range(null, 500),
      range(0, 0),
      range(900, 900),
    ]) {
      expect(() => assertListingPriceRange(ok)).not.toThrow();
    }
  });

  it("refuse une fourchette inversée plutôt que rendre une liste vide en silence", () => {
    expect(() => assertListingPriceRange(range(5000, 1000))).toThrow(InvalidListingPriceRangeError);
  });

  it("refuse une borne négative, décimale ou non finie", () => {
    for (const bad of [
      range(-1, null),
      range(null, 10.5),
      range(Number.NaN, null),
      range(null, Number.POSITIVE_INFINITY),
    ]) {
      expect(() => assertListingPriceRange(bad)).toThrow(InvalidListingPriceRangeError);
    }
  });
});
