const SEQUENCE_DIGITS = 4;

/**
 * La référence d'une commande fournisseur, à nous : `PO-<année>-<numéro>`,
 * le numéro sur quatre chiffres au moins (`plan-stock.md`, § 4.3).
 * L'année est celle de Paris au brouillon ; le numéro vient du compteur de
 * cette année, qui ne revient jamais en arrière.
 */
export function purchaseOrderReference(year: number, sequence: number): string {
  return `PO-${year}-${String(sequence).padStart(SEQUENCE_DIGITS, "0")}`;
}
