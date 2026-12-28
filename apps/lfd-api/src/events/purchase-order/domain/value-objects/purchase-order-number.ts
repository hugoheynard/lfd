const RANK_DIGITS = 4;

/**
 * `BC-AAAA-NNNN`, gardé d'une version à l'autre. Ce n'est pas une pièce
 * comptable : un trou dans la suite est admis.
 */
export function purchaseOrderNumber(year: number, rank: number): string {
  return `BC-${String(year)}-${String(rank).padStart(RANK_DIGITS, "0")}`;
}

/** Le nom du fichier remis : `BC-2026-0001-v2.pdf`. */
export function purchaseOrderFileName(order: {
  readonly number: string;
  readonly version: number;
}): string {
  return `${order.number}-v${String(order.version)}.pdf`;
}
