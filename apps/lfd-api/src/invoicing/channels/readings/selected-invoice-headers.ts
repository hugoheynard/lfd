import type { InvoiceHeader } from "./invoice-record.js";

/** Ce qu'une sélection retient, parmi les pièces que l'appelant tient déjà. */
export interface InvoiceHeaderSelection {
  /** Les pièces parmi lesquelles choisir — l'appelant les tient de ses propres tables. */
  readonly amongIds: readonly string[];
  /** `380` facture, `381` avoir. */
  readonly type: "380" | "381";
  readonly legalEntityId?: string;
  /** `AAAA-MM-JJ`, inclus. */
  readonly issuedFrom?: string;
  /** `AAAA-MM-JJ`, inclus. */
  readonly issuedTo?: string;
  /** Le payeur légal, identifiant opaque. */
  readonly payerRef?: string;
  /** Les avoirs de ces factures seulement. */
  readonly correcting?: readonly string[];
}

/**
 * **La tête des pièces d'une sélection** — parmi des identifiants que
 * l'appelant tient, celles d'une sorte, d'une société, d'une période, d'un
 * payeur, ou qui corrigent telles factures. La liste des factures libres :
 * l'application lit ses pièces libres dans sa table, et demande ici le tri
 * sur les colonnes de la facture, en une requête.
 */
export abstract class SelectedInvoiceHeaders {
  /** Les plus récentes d'abord (jour d'émission, puis numéro). */
  abstract select(selection: InvoiceHeaderSelection): Promise<readonly InvoiceHeader[]>;
}
