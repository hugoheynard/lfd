import { InvalidGiftLimitError, InvalidGiftRuleError } from "../errors/gift-offer-errors.js";

/** Au-delà, c'est une faute de frappe — et la colonne reste loin de sa borne. */
export const GIFT_LIMIT_MAX = 1_000_000;

/** @throws {InvalidGiftLimitError} ni entier, ni entre 1 et {@link GIFT_LIMIT_MAX}. */
export function giftLimit(subject: "commandes" | "cadeaux", raw: number): number {
  if (!Number.isInteger(raw) || raw < 1 || raw > GIFT_LIMIT_MAX) {
    throw new InvalidGiftLimitError(subject, GIFT_LIMIT_MAX);
  }
  return raw;
}

/** `per_item` : une pièce par article éligible ; `per_order` : une par commande. */
export const GIFT_RULES = ["per_item", "per_order"] as const;
export type GiftRule = (typeof GIFT_RULES)[number];

/** @throws {InvalidGiftRuleError} la valeur n'est pas l'une des deux. */
export function giftRule(raw: string): GiftRule {
  const found = GIFT_RULES.find((rule) => rule === raw);
  if (found === undefined) {
    throw new InvalidGiftRuleError(raw);
  }
  return found;
}

/** Une ligne telle qu'elle se compte pour un cadeau. */
export interface CountedLine {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit?: "piece" | "weight" | undefined;
}

/**
 * Les articles éligibles d'un panier : ses pièces, et UN par ligne vendue au
 * poids — ses grammes ne sont pas des articles.
 */
export function eligiblePiecesIn(
  lines: readonly CountedLine[],
  eligible: readonly string[],
): number {
  return lines
    .filter((line) => eligible.includes(line.sku))
    .reduce((sum, line) => sum + (line.saleUnit === "weight" ? 1 : line.quantity), 0);
}

/** Ce que la règle donne pour ce nombre d'articles éligibles ; `0` sans aucun. */
export function giftsFor(rule: GiftRule, eligiblePieces: number): number {
  return rule === "per_item" ? eligiblePieces : Math.min(eligiblePieces, 1);
}
