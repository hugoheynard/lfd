import type { SeasonProduct } from "../season-product.js";
import { Season, type SeasonDetails } from "../season.js";

/** Des dates comparées entre elles seulement, jamais à l'horloge. */
export const PE27: SeasonDetails = {
  code: "PE27",
  buyingFrom: "2000-09-01",
  buyingTo: "2001-02-28",
  salesFrom: "2001-02-01",
  salesTo: "2001-07-31",
};

export const declaredSeason = (overrides: Partial<SeasonDetails> = {}): Season =>
  Season.declare({ id: "se-1", ...PE27, ...overrides });

export const line = (
  productId: string,
  targetPieces: number | null = null,
  carryOver = false,
): SeasonProduct => ({
  ...{ productId, targetPieces, carryOver, referenceProductIds: [] },
});
