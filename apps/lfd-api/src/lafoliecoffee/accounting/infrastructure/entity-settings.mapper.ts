import type {
  EntityCollectionSettings as EntityCollectionSettingsRow,
  InvoiceIssuer as InvoiceIssuerRow,
} from "../../../platform/database/client/client.js";
import {
  type BankCollectionLimitsSnapshot,
  EntityCollectionSettings,
  type EntityCollectionSettingsSnapshot,
} from "../domain/entities/entity-collection-settings.js";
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

/** Ligne d'`entity_collection_settings` et ses plafonds → agrégat. */
export function toCollectionSettings(
  row: EntityCollectionSettingsRow,
  bankLimits: readonly BankCollectionLimitsSnapshot[],
): EntityCollectionSettings {
  return EntityCollectionSettings.reconstitute(row, bankLimits);
}

/** Agrégat → colonnes d'`entity_collection_settings`, sans la clé ni `version`. */
export function collectionSettingsColumns(
  snapshot: EntityCollectionSettingsSnapshot,
): Omit<EntityCollectionSettingsSnapshot, "legalEntityId" | "version"> {
  return {
    mandateContractDescription: snapshot.mandateContractDescription,
    mandatePaymentType: snapshot.mandatePaymentType,
    mandateScheme: snapshot.mandateScheme,
    preNotificationDays: snapshot.preNotificationDays,
    autoCollectionEnabled: snapshot.autoCollectionEnabled,
    autoCollectionDelayHours: snapshot.autoCollectionDelayHours,
    collectionDaysAfterClosure: snapshot.collectionDaysAfterClosure,
    depositCutoffBusinessDays: snapshot.depositCutoffBusinessDays,
    depositCutoffTime: snapshot.depositCutoffTime,
  };
}

/** Ce qu'une ligne de plafonds rend à l'agrégat des réglages. */
export const BANK_LIMITS_SELECT = {
  scheme: true,
  perDebitCents: true,
  perRemittanceCents: true,
  monthlyCents: true,
} as const;
