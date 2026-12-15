/** La nature d'un écart (`plan-stock.md`, § 4.7) : des valeurs écrites. */
export const INVOICE_GAP_KINDS = ["unreceived", "price", "uninvoiced"] as const;
export type InvoiceGapKind = (typeof INVOICE_GAP_KINDS)[number];

/** Un écart entre ce qui est commandé, reçu et facturé, sur une ligne. */
export interface InvoiceGap {
  readonly kind: InvoiceGapKind;
  /** Les pièces en cause, au moins une. */
  readonly pieces: number;
  /** Prix facturé moins prix commandé, par pièce ; `null` pour un écart de quantité. */
  readonly unitGapMinor: number | null;
}

export interface ReconciledLine {
  readonly pieces: number;
  readonly unitPriceMinor: number;
  readonly orderedUnitPriceMinor: number;
  readonly received: number;
  /** Les pièces que d'autres factures validées couvrent déjà. */
  readonly invoicedBefore: number;
}

/**
 * **Le rapprochement d'une ligne** (`plan-stock.md`, § 4.7) : ce que cette
 * facture demande au-delà du reçu, le prix qui n'est pas celui de la commande,
 * et le reçu que personne n'a encore facturé. Les factures déjà validées
 * comptent dans le facturé ; un brouillon, non.
 */
export function gapsOf(line: ReconciledLine): readonly InvoiceGap[] {
  const invoiced = line.invoicedBefore + line.pieces;
  const unreceived = Math.min(line.pieces, Math.max(0, invoiced - line.received));
  const uninvoiced = Math.max(0, line.received - invoiced);
  const unitGapMinor = line.unitPriceMinor - line.orderedUnitPriceMinor;
  const gaps: readonly InvoiceGap[] = [
    { kind: "unreceived", pieces: unreceived, unitGapMinor: null },
    { kind: "price", pieces: unitGapMinor === 0 ? 0 : line.pieces, unitGapMinor },
    { kind: "uninvoiced", pieces: uninvoiced, unitGapMinor: null },
  ];
  return gaps.filter((gap) => gap.pieces > 0);
}

/** Le même écart, à la pièce et au prix près. */
export function sameGap(a: InvoiceGap, b: InvoiceGap): boolean {
  return a.kind === b.kind && a.pieces === b.pieces && a.unitGapMinor === b.unitGapMinor;
}
