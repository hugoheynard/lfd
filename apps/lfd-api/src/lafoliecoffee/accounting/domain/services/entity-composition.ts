import type { CreditorSnapshot } from "../creditor-snapshot.js";
import type { EntityCollectionSettings } from "../entities/entity-collection-settings.js";
import type { InvoiceIssuerSettings } from "../entities/invoice-issuer-settings.js";
import type { LegalEntity } from "../entities/legal-entity.js";
import { EntityCannotCollectError } from "../errors/accounting-errors.js";
import type { InvoiceSellerFacts } from "./invoice-issuance-blockers.js";

/**
 * Le vendeur tel que `invoiceIssuanceBlockers` le juge — l'identité de la
 * société et la facturation de l'entité, copiées à plat.
 */
export function invoiceSellerFactsOf(
  entity: LegalEntity,
  issuer: InvoiceIssuerSettings,
): InvoiceSellerFacts {
  return {
    legalEntityId: entity.id,
    name: entity.name,
    legalForm: entity.legalForm,
    rcs: entity.rcs,
    vatNumber: entity.vatNumber,
    archived: entity.archived,
    paymentTerms: issuer.paymentTerms,
    invoicePrefix: issuer.invoicePrefix?.value ?? null,
  };
}

/**
 * **L'émetteur figé**, à recopier sur un mandat, une facture ou un lot
 * (`plan-legal-entities.md`, § 4.3) : la société et son compte créancier,
 * l'échéance au virement de sa facturation, les réglages de son prélèvement.
 *
 * Composé des trois agrégats lus dans la même unité de travail : la
 * photographie est celle de la transaction de l'appelant. Il refuse plutôt que
 * de rendre des chaînes vides qu'un gabarit imprimerait sans broncher.
 *
 * @throws {EntityCannotCollectError} la société ne peut pas encaisser.
 */
export function creditorSnapshotOf(
  entity: LegalEntity,
  issuer: InvoiceIssuerSettings,
  settings: EntityCollectionSettings,
): CreditorSnapshot {
  const ics = entity.ics;
  const account = entity.creditorAccount;
  const missing = entity.missingToCollect();
  if (missing.length > 0 || ics === null || account === null) {
    throw new EntityCannotCollectError(missing);
  }
  return {
    legalEntityId: entity.id,
    name: entity.name,
    legalForm: entity.legalForm,
    siren: entity.siren.value,
    vatNumber: entity.vatNumber,
    rcs: entity.rcs,
    shareCapitalCents: entity.shareCapitalCents,
    addressLines: entity.address.lines(),
    ics: ics.value,
    creditorIban: account.iban.value,
    creditorBic: account.bic.value,
    accountHolder: account.holder,
    accountAddressLines: account.address.lines(),
    preNotificationDays: settings.preNotificationDays,
    collectionDaysAfterClosure: settings.collectionSchedule.daysAfterClosure,
    transferDueDaysAfterIssue: issuer.transferDueDaysAfterIssue,
    mandateContractDescription: settings.mandateDefaults.contractDescription,
    mandatePaymentType: settings.mandateDefaults.paymentType,
    mandateScheme: settings.mandateScheme,
  };
}
