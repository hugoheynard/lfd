import type { InvoiceDocumentLine } from "../entities/invoice-document.types.js";
import { unitPrice } from "./invoice-pdf-wording.js";
import { priceDiscountNote } from "./invoice-price-discount.js";

/** Le motif de l'arrondi d'une ligne regroupée, commun au PDF et au Factur-X. */
export const LINE_ROUNDING_LABEL = "Arrondi des bons";

/**
 * La phrase d'une remise de ligne v2 (BT-147/148), commune au PDF et au
 * Factur-X : « Remise 12 % : Promo printemps » — le taux se dérive du brut
 * et du net, les motifs sont ceux de la ligne. `null` sans remise.
 */
export function lineAllowanceNote(line: InvoiceDocumentLine): string | null {
  const gross = line.grossUnitPriceMillicents;
  const reasons = line.allowanceReasons;
  if (gross === undefined || reasons === undefined) {
    return null;
  }
  return priceDiscountNote(line.unitPriceMillicents, {
    grossUnitPriceMillicents: gross,
    labels: reasons,
  });
}

/**
 * Ce que la facture dit d'UNE ligne sous sa désignation : le prix brut et sa remise,
 * puis sa note. Le PDF et les écrans d'une facture émise lisent ces mêmes phrases.
 *
 * La note d'un groupe n'en fait pas partie : elle se dit une fois, sous sa dernière
 * ligne (`printedGroupMention`).
 */
export function lineMentionsOf(line: InvoiceDocumentLine): readonly string[] {
  const allowance = lineAllowanceNote(line);
  const gross = line.grossUnitPriceMillicents;
  const discount =
    allowance === null || gross === undefined
      ? null
      : `Prix brut HT ${unitPrice(gross)} · ${allowance}`;
  const note = line.group === undefined ? (line.note ?? null) : null;
  return [discount, note].filter((mention): mention is string => mention !== null);
}
