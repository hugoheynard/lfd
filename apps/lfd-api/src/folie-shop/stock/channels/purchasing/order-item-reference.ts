/**
 * Un article de commande fournisseur, vu du stock : l'identifiant opaque des
 * achats et ce qu'il en recopie pour l'écran. Aucun prix : celui qui compte
 * les pièces ne voit pas ce qu'elles valent.
 */
export interface OrderItemReference {
  readonly orderItemId: string;
  readonly orderReference: string;
  readonly supplierName: string;
  /** La devise de la commande (ISO 4217) : la réception demande son taux. */
  readonly currencyCode: string;
  readonly sku: string;
}
