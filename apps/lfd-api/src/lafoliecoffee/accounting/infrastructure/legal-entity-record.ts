import type { EntityRecord } from "../../../legal-entities/channels/readings/entity-records.js";
import type { EntityCollectionSettings } from "../domain/entities/entity-collection-settings.js";
import type { InvoiceIssuerSettings } from "../../../invoicing/channels/issuer/index.js";
import type { LegalEntityRecord } from "../domain/ports/legal-entity.reader.js";
import type { SepaScheme } from "../domain/value-objects/sepa-scheme.js";
import { invoiceSellerFactsOf } from "../../../invoicing/channels/requests/index.js";
import { sellerBlockers } from "../domain/services/invoice-issuance-blockers.js";

/**
 * La fiche de la société (canal `legal-entities`) + la facturation et le
 * prélèvement de l'entité → la fiche d'écran.
 *
 * 🔴 **L'ordre des clés est celui de la réponse servie** : la forme JSON de
 * `GET /admin/accounting/legal-entities` ne change pas, octet pour octet. Les
 * champs de la société et ceux de l'application s'y entrelacent ; on les
 * recopie un à un plutôt que d'étaler la fiche, qui changerait l'ordre.
 */
export function toLegalEntityRecord(
  record: EntityRecord,
  issuer: InvoiceIssuerSettings,
  settings: EntityCollectionSettings,
): LegalEntityRecord {
  const billing = issuer.toPersistence();
  const collection = settings.toPersistence();
  return {
    id: record.id,
    name: record.name,
    legalForm: record.legalForm,
    siren: record.siren,
    vatNumber: record.vatNumber,
    rcs: record.rcs,
    shareCapitalCents: record.shareCapitalCents,
    addressLine1: record.addressLine1,
    addressLine2: record.addressLine2,
    postalCode: record.postalCode,
    city: record.city,
    countryCode: record.countryCode,
    ics: record.ics,
    creditorAccountLast4: record.creditorAccountLast4,
    creditorBic: record.creditorBic,
    creditorAccountHolder: record.creditorAccountHolder,
    creditorAccountLine1: record.creditorAccountLine1,
    creditorAccountLine2: record.creditorAccountLine2,
    creditorAccountPostalCode: record.creditorAccountPostalCode,
    creditorAccountCity: record.creditorAccountCity,
    creditorAccountCountryCode: record.creditorAccountCountryCode,
    creditorIdentityFrozen: record.creditorIdentityFrozen,
    pendingCreditorAccount: record.pendingCreditorAccount,
    preNotificationDays: collection.preNotificationDays,
    transferDueDaysAfterIssue: billing.transferDueDaysAfterIssue,
    autoCollectionEnabled: collection.autoCollectionEnabled,
    collectionProcedureMode: settings.procedureMode,
    autoCollectionDelayHours: collection.autoCollectionDelayHours,
    collectionDaysAfterClosure: collection.collectionDaysAfterClosure,
    depositCutoff: settings.collectionSchedule.depositCutoff,
    bankCollectionLimits: { CORE: limitsView(settings, "CORE"), B2B: limitsView(settings, "B2B") },
    invoicePaymentTerms: {
      latePenaltyRateBasisPoints: billing.invoiceLatePenaltyRateBasisPoints,
      recoveryIndemnityCents: billing.invoiceRecoveryIndemnityCents,
      earlyPaymentDiscount: billing.invoiceEarlyPaymentDiscount,
    },
    // Du domaine : une seule définition de « peut facturer » (identité ET préfixe).
    missingToInvoice: sellerBlockers(
      invoiceSellerFactsOf({ ...record, archived: record.archivedAt !== null }, issuer),
    ).map((blocker) => blocker.message),
    invoicePrefix: billing.invoicePrefix,
    invoicePrefixFrozen: issuer.invoicePrefixFrozen,
    mandateContractDescription: collection.mandateContractDescription,
    mandatePaymentType: collection.mandatePaymentType,
    mandateScheme: collection.mandateScheme,
    archivedAt: record.archivedAt,
    canCollect: record.canCollect,
    missingToCollect: record.missingToCollect,
    hasLogo: record.hasLogo,
    isLastActive: record.isLastActive,
  };
}

/** Les plafonds d'un schéma, tels que l'écran les lit ; `null` = non renseigné. */
function limitsView(
  settings: EntityCollectionSettings,
  scheme: SepaScheme,
): LegalEntityRecord["bankCollectionLimits"][SepaScheme] {
  const limits = settings.bankCollectionLimits(scheme);
  return {
    perDebitCents: limits.perDebitCents,
    perRemittanceCents: limits.perRemittanceCents,
    monthlyCents: limits.monthlyCents,
  };
}
