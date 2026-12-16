import type { InvoiceDocumentLine } from "../entities/invoice-document.types.js";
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
