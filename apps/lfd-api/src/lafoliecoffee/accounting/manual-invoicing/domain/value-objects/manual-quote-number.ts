import { InvalidManualInvoicingReferenceError } from "../errors/manual-invoicing-reference-errors.js";

/** Le préfixe d'un devis libre : il ne se confond pas avec une facture (`FA-`). */
export const MANUAL_QUOTE_NUMBER_PREFIX = "DV";
const RANK_DIGITS = 6;
const RANK_MAX = 999_999;
const FIRST_YEAR = 2000;
const LAST_YEAR = 9999;
/** Le préfixe de la société : celui de ses factures, de 2 à 6 majuscules. */
const ENTITY_PREFIX_PATTERN = /^[A-Z]{2,6}$/u;

/**
 * **Le numéro d'un devis libre** — `DV-<préfixe de la société>-<année>-<rang
 * sur 6 chiffres>`, par exemple `DV-LFD-2026-000012` (`plan-facture-libre.md`,
 * § 2.6). Le préfixe est celui des factures de la société ; le rang vient
 * d'un compteur à part (`manual_quote_counter`) : un devis n'oblige pas à
 * une suite sans trou, mais deux devis ne portent jamais le même numéro. La
 * base tient la même forme (`manual_quote_number_shape`).
 */
export class ManualQuoteNumber {
  private constructor(readonly value: string) {}

  /** @throws {InvalidManualInvoicingReferenceError} un préfixe, une année ou un rang hors bornes. */
  static compose(entityPrefix: string, year: number, rank: number): ManualQuoteNumber {
    if (!ENTITY_PREFIX_PATTERN.test(entityPrefix)) {
      throw new InvalidManualInvoicingReferenceError(
        "numéro de devis",
        `« ${entityPrefix} » n'est pas un préfixe de société (2 à 6 majuscules) : le corriger sur la fiche de la société.`,
      );
    }
    if (!Number.isInteger(year) || year < FIRST_YEAR || year > LAST_YEAR) {
      throw new InvalidManualInvoicingReferenceError(
        "numéro de devis",
        `${String(year)} n'est pas une année sur quatre chiffres.`,
      );
    }
    if (!Number.isInteger(rank) || rank < 1 || rank > RANK_MAX) {
      throw new InvalidManualInvoicingReferenceError(
        "numéro de devis",
        `Le rang ${String(rank)} est hors de la suite (1 à ${String(RANK_MAX)}) : prévenir l'équipe technique.`,
      );
    }
    const padded = String(rank).padStart(RANK_DIGITS, "0");
    return new ManualQuoteNumber(
      `${MANUAL_QUOTE_NUMBER_PREFIX}-${entityPrefix}-${String(year)}-${padded}`,
    );
  }
}
