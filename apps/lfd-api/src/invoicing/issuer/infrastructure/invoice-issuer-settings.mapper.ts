import type { InvoiceIssuer as InvoiceIssuerRow } from "../../../platform/database/client/client.js";
import {
  InvoiceIssuerSettings,
  type InvoiceIssuerSettingsSnapshot,
} from "../domain/entities/invoice-issuer-settings.js";

/** Ligne d'`invoice_issuer` → agrégat ; `invoicesIssued` est lu à part (`invoice`). */
export function toInvoiceIssuerSettings(
  row: InvoiceIssuerRow,
  invoicesIssued: boolean,
): InvoiceIssuerSettings {
  return InvoiceIssuerSettings.reconstitute({ ...row, invoicesIssued });
}

/**
 * Agrégat → colonnes d'`invoice_issuer`. Ni la clé, ni `version` (comparée et
 * incrémentée par `save`), ni `invoicesIssued`, qui n'a pas de colonne.
 */
export function invoiceIssuerSettingsColumns(
  snapshot: InvoiceIssuerSettingsSnapshot,
): Omit<InvoiceIssuerSettingsSnapshot, "legalEntityId" | "version" | "invoicesIssued"> {
  return {
    invoicePrefix: snapshot.invoicePrefix,
    invoiceLatePenaltyRateBasisPoints: snapshot.invoiceLatePenaltyRateBasisPoints,
    invoiceRecoveryIndemnityCents: snapshot.invoiceRecoveryIndemnityCents,
    invoiceEarlyPaymentDiscount: snapshot.invoiceEarlyPaymentDiscount,
    transferDueDaysAfterIssue: snapshot.transferDueDaysAfterIssue,
  };
}
