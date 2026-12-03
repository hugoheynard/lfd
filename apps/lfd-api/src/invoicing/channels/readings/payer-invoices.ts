import type { InvoiceRecord } from "./invoice-record.js";

/** Le payeur, les pièces vues en plus, et la sélection éventuelle. */
export interface PayerInvoicesQuery {
  /** Le payeur légal, identifiant opaque. */
  readonly payerRef: string;
  /**
   * Les pièces que l'appelant donne à voir en plus — un sous-compte voit la
   * facture de sa maison mère qui porte sa commande. C'est l'appelant qui
   * sait pourquoi : le bloc ne connaît ni commande ni société.
   */
  readonly alsoIds: readonly string[];
  /** Restreindre à ces pièces ; absent : toutes. */
  readonly onlyIds?: readonly string[];
}

/**
 * **Les pièces d'un payeur, ∪ celles que l'appelant ajoute** — « Mes
 * factures » et la fiche client. Le mur reste à l'appelant (ce qu'il passe
 * en `alsoIds`) ; le bloc applique seulement « payeur ou ajoutée ».
 */
export abstract class PayerInvoices {
  /** Dans l'ordre des numéros (année, rang), croissant. */
  abstract of(query: PayerInvoicesQuery): Promise<readonly InvoiceRecord[]>;
}
