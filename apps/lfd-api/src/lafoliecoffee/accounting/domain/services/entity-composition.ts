import type { CreditorSnapshot } from "../creditor-snapshot.js";
import type { EntityCollectionSettings } from "../entities/entity-collection-settings.js";
import type { InvoiceIssuerSettings } from "../entities/invoice-issuer-settings.js";
import { EntityCannotCollectError } from "../errors/accounting-errors.js";
import type { InvoiceSellerFacts } from "./invoice-issuance-blockers.js";

/**
 * L'identité de la société, telle que la composition la lit — la forme de
 * `PrintableIdentityView`, que le canal `legal-entities` publie.
 */
export interface SellerIdentity {
  readonly id: string;
  readonly name: string;
  readonly legalForm: string;
  readonly siren: string;
  readonly vatNumber: string;
  readonly rcs: string;
  readonly shareCapitalCents: number;
  readonly addressLines: readonly string[];
  readonly archived: boolean;
}

/**
 * Le compte créancier de la société, tel que la composition le lit — la forme
 * de `CreditorAccountView`, que le canal `legal-entities` publie.
 */
export interface SellerCreditor {
  readonly ics: string | null;
  readonly creditorIban: string | null;
  readonly creditorBic: string | null;
  readonly accountHolder: string | null;
  readonly accountAddressLines: readonly string[] | null;
  /** Vide quand la société peut encaisser ; l'archivage compris. */
  readonly missingToCollect: readonly string[];
}

/**
 * Le vendeur tel que `invoiceIssuanceBlockers` le juge — l'identité de la
 * société et la facturation de l'entité, copiées à plat.
 */
export function invoiceSellerFactsOf(
  identity: Pick<SellerIdentity, "id" | "name" | "legalForm" | "rcs" | "vatNumber" | "archived">,
  issuer: InvoiceIssuerSettings,
): InvoiceSellerFacts {
  return {
    legalEntityId: identity.id,
    name: identity.name,
    legalForm: identity.legalForm,
    rcs: identity.rcs,
    vatNumber: identity.vatNumber,
    archived: identity.archived,
    paymentTerms: issuer.paymentTerms,
    invoicePrefix: issuer.invoicePrefix?.value ?? null,
  };
}

/**
 * **L'émetteur figé**, à recopier sur un mandat, une facture ou un lot
 * (`plan-legal-entities.md`, § 4.3) : la société et son compte créancier,
 * l'échéance au virement de sa facturation, les réglages de son prélèvement.
 *
 * Composé de lectures faites dans la même unité de travail : la photographie
 * est celle de la transaction de l'appelant. Il refuse plutôt que de rendre
 * des chaînes vides qu'un gabarit imprimerait sans broncher — « ce qui manque »
 * est celui que la société a nommé.
 *
 * @throws {EntityCannotCollectError} la société ne peut pas encaisser.
 */
export function creditorSnapshotOf(
  identity: SellerIdentity,
  creditor: SellerCreditor,
  issuer: InvoiceIssuerSettings,
  settings: EntityCollectionSettings,
): CreditorSnapshot {
  const { ics, creditorIban, accountAddressLines } = creditor;
  if (
    creditor.missingToCollect.length > 0 ||
    ics === null ||
    creditorIban === null ||
    accountAddressLines === null
  ) {
    throw new EntityCannotCollectError(creditor.missingToCollect);
  }
  return {
    legalEntityId: identity.id,
    name: identity.name,
    legalForm: identity.legalForm,
    siren: identity.siren,
    vatNumber: identity.vatNumber,
    rcs: identity.rcs,
    shareCapitalCents: identity.shareCapitalCents,
    addressLines: identity.addressLines,
    ics,
    creditorIban,
    creditorBic: creditor.creditorBic,
    accountHolder: creditor.accountHolder,
    accountAddressLines,
    preNotificationDays: settings.preNotificationDays,
    collectionDaysAfterClosure: settings.collectionSchedule.daysAfterClosure,
    transferDueDaysAfterIssue: issuer.transferDueDaysAfterIssue,
    mandateContractDescription: settings.mandateDefaults.contractDescription,
    mandatePaymentType: settings.mandateDefaults.paymentType,
    mandateScheme: settings.mandateScheme,
  };
}
