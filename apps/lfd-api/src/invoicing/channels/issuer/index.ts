/**
 * **Les réglages de l'émetteur, en lecture** — les conditions de paiement,
 * le délai du virement et leurs bornes, que la fiche d'une société affiche
 * et que l'application cite dans ses phrases de refus. Seul le bloc les
 * écrit (`plan-bloc-invoicing.md`, § 3.4) : l'agrégat ne sort qu'en type.
 */
export type {
  InvoiceIssuerSettings,
  InvoiceIssuerSettingsSnapshot,
} from "../../issuer/domain/entities/invoice-issuer-settings.js";
export {
  TRANSFER_DUE_DAYS_DEFAULT,
  TRANSFER_DUE_DAYS_MAX,
  TRANSFER_DUE_DAYS_MIN,
} from "../../issuer/domain/entities/invoice-issuer-settings.js";
export * from "../../issuer/domain/value-objects/invoice-payment-terms.js";
export * from "../../issuer/domain/value-objects/invoice-prefix.js";
export * from "../../issuer/domain/errors/issuer-errors.js";
export * from "../../invoice/domain/errors/invoice-issuance-errors.js";
export { issuerSettingsOfRecord } from "./issuer-settings-of-record.js";
