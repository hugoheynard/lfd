/** Une commande de « Factures à reprendre », telle que l'équipe la lit. */
export interface FolieEventInvoiceRefusalView {
  readonly purchaseId: string;
  readonly buyerName: string;
  readonly totalCents: number;
  readonly paidAt: string | null;
  /** Ce qui manque, en phrases, au dernier essai. */
  readonly reasons: readonly string[];
  readonly attempts: number;
  readonly refusedAt: string;
}
