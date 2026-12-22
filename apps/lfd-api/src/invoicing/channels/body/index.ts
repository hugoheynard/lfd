/**
 * **Le corps d'une pièce, tel que le bloc le publie** — ce qu'une
 * application lit d'une facture ou d'un avoir sans en posséder l'agrégat :
 * ses types, son numéro, son unité, son engagement budgétaire, sa remise de
 * prix et ses erreurs de lecture.
 *
 * L'agrégat `Invoice` ne sort qu'en **type** : une application le lit (ses
 * getters, `toState()`), elle ne le construit pas — une pièce naît par
 * `Invoices.issue` ou se relit par `invoicesOfRecords`
 * (`documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 2–3).
 */
export type {
  Invoice,
  IssueCreditNoteInput,
  IssueInvoiceInput,
} from "../../invoice/domain/entities/invoice.js";
export * from "../../invoice/domain/entities/invoice.types.js";
export * from "../../invoice/domain/value-objects/invoice-budget-commitment.js";
export * from "../../invoice/domain/value-objects/invoice-quantity.js";
export * from "../../invoice/domain/value-objects/invoice-unit.js";
export * from "../../numbering/domain/value-objects/invoice-number.js";
export * from "../../documents/domain/services/invoice-price-discount.js";
export * from "../../documents/domain/services/invoice-printed-quantity.js";
export * from "../../invoice/domain/errors/invoice-errors.js";
export * from "../../invoice/domain/errors/invoice-not-found.error.js";
export * from "../../invoice/domain/value-objects/invoice-discount-keys.js";

/**
 * **À payer par carte** (moyen 48 sans déjà payé) : la règle du bloc, que les
 * lectures d'une application appliquent sans la recopier — une telle facture
 * est impayée tant que `InvoiceCardSettlements` ne la dit pas réglée.
 */
export { isCardToPay } from "../../invoice/domain/entities/invoice-prepayment.js";
