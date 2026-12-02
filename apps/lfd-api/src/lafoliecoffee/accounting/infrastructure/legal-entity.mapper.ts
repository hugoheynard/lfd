import type { LegalEntityRecord } from "../domain/ports/legal-entity.reader.js";

import type { FieldCipher } from "../../../platform/crypto/field-cipher.js";
import type { LegalEntity as LegalEntityRow } from "../../../platform/database/client/client.js";
import type { EntityCollectionSettings } from "../domain/entities/entity-collection-settings.js";
import type { InvoiceIssuerSettings } from "../domain/entities/invoice-issuer-settings.js";
import { LegalEntity, type LegalEntitySnapshot } from "../domain/entities/legal-entity.js";
import type { SepaScheme } from "../domain/value-objects/sepa-scheme.js";
import { invoiceSellerFactsOf } from "../domain/services/entity-composition.js";
import { sellerBlockers } from "../domain/services/invoice-issuance-blockers.js";

/**
 * Ligne → agrégat. Les value objects **revalident** au passage : une ligne écrite
 * par une main tierce (script, correction en SQL) est refusée à la relecture
 * plutôt que promenée dans le domaine.
 */
export function toDomain(row: LegalEntityRow, cipher: FieldCipher): LegalEntity {
  return LegalEntity.reconstitute(toSnapshot(row, cipher));
}

/**
 * L'IBAN créancier CONFIRMÉ — le scellé, et lui seul.
 *
 * 🔴 L'instantané du créancier (factures, lot SEPA, mandat, arrêtés) se bâtit
 * sur ce que rend cette fonction : ni la proposition en attente
 * (`pending_creditor_iban_sealed`), ni l'ancienne colonne claire
 * `creditor_iban`, restée en base hors du schéma. Une entité qui n'aurait que
 * la valeur claire se lit sans compte, et son compte se ressaisit par l'écran
 * — première saisie, donc immédiate.
 */
function creditorIbanOf(row: LegalEntityRow, cipher: FieldCipher): string | null {
  return openSealed(row.creditorIbanSealed, cipher);
}

/** Un scellé ouvert, ou `null` s'il n'y en a pas. */
function openSealed(sealed: string | null, cipher: FieldCipher): string | null {
  return sealed === null || sealed === "" ? null : cipher.open(sealed);
}

/** Un IBAN scellé pour l'écriture, ou `null`. */
function sealOrNull(iban: string | null, cipher: FieldCipher): string | null {
  return iban === null || iban === "" ? null : cipher.seal(iban);
}

/**
 * Les trois agrégats d'une entité → la fiche d'écran. La forme de la fiche ne
 * change pas : elle se compose de la société, de sa facturation et des
 * réglages de son prélèvement.
 */
export function toView(
  entity: LegalEntity,
  issuer: InvoiceIssuerSettings,
  settings: EntityCollectionSettings,
  isLastActive: boolean,
): LegalEntityRecord {
  const snapshot = entity.toPersistence();
  const billing = issuer.toPersistence();
  const collection = settings.toPersistence();
  return {
    id: snapshot.id,
    name: snapshot.name,
    legalForm: snapshot.legalForm,
    siren: snapshot.siren,
    vatNumber: snapshot.vatNumber,
    rcs: snapshot.rcs,
    shareCapitalCents: snapshot.shareCapitalCents,
    addressLine1: snapshot.addressLine1,
    addressLine2: snapshot.addressLine2,
    postalCode: snapshot.postalCode,
    city: snapshot.city,
    countryCode: snapshot.countryCode,
    // `null` devient `""` : l'absence d'ICS est un état normal et durable, pas
    // une donnée manquante à signaler. Ce que l'écran doit dire de cette absence
    // est déjà dans `missingToCollect`, rédigé une seule fois.
    ics: snapshot.ics ?? "",
    // 🔴 Le compte ne sort JAMAIS d'ici en entier. Quatre caractères suffisent à
    // reconnaître un compte, ce qui est la seule question qu'on se pose devant
    // une fiche — et c'est la seule question à laquelle une réponse d'API a le
    // droit de répondre.
    creditorAccountLast4: snapshot.creditorIban?.slice(-4) ?? "",
    creditorBic: snapshot.creditorBic ?? "",
    // Le bloc du RIB, lui, ressort EN ENTIER : titulaire et adresse s'impriment
    // sur chaque mandat qu'on fait signer. Rien à y masquer — et le masquer
    // empêcherait de relire ce qu'on va imprimer.
    creditorAccountHolder: snapshot.creditorAccountHolder ?? "",
    creditorAccountLine1: snapshot.creditorAccountLine1 ?? "",
    creditorAccountLine2: snapshot.creditorAccountLine2 ?? "",
    creditorAccountPostalCode: snapshot.creditorAccountPostalCode ?? "",
    creditorAccountCity: snapshot.creditorAccountCity ?? "",
    creditorAccountCountryCode: snapshot.creditorAccountCountryCode ?? "",
    creditorIdentityFrozen: entity.creditorIdentityFrozen,
    pendingCreditorAccount: pendingView(entity),
    preNotificationDays: collection.preNotificationDays,
    transferDueDaysAfterIssue: billing.transferDueDaysAfterIssue,
    autoCollectionEnabled: collection.autoCollectionEnabled,
    autoCollectionDelayHours: collection.autoCollectionDelayHours,
    collectionDaysAfterClosure: collection.collectionDaysAfterClosure,
    depositCutoff: settings.collectionSchedule.depositCutoff,
    bankCollectionLimits: { CORE: limitsView(settings, "CORE"), B2B: limitsView(settings, "B2B") },
    invoicePaymentTerms: {
      latePenaltyRateBasisPoints: billing.invoiceLatePenaltyRateBasisPoints,
      recoveryIndemnityCents: billing.invoiceRecoveryIndemnityCents,
      earlyPaymentDiscount: billing.invoiceEarlyPaymentDiscount,
    },
    // Du domaine, comme `missingToCollect` : une seule définition de « peut facturer ».
    missingToInvoice: sellerBlockers(invoiceSellerFactsOf(entity, issuer)).map(
      (blocker) => blocker.message,
    ),
    invoicePrefix: billing.invoicePrefix,
    invoicePrefixFrozen: issuer.invoicePrefixFrozen,
    mandateContractDescription: collection.mandateContractDescription,
    mandatePaymentType: collection.mandatePaymentType,
    mandateScheme: collection.mandateScheme,
    archivedAt: snapshot.archivedAt?.toISOString() ?? null,
    canCollect: entity.canCollect(),
    missingToCollect: entity.missingToCollect(),
    // 🔴 Un booléen, jamais `snapshot.logoKey`. La clé de stockage est un détail
    // interne du bucket, et une clé qui SORT d'une API est une clé qu'on finit
    // par accepter en ENTRÉE. Un e2e le tient.
    hasLogo: entity.hasLogo,
    // Passé plutôt que déduit : le mapper voit UNE entité, et « la dernière »
    // est une propriété de l'ensemble. Le lui faire calculer supposerait de lui
    // donner un dépôt, c'est-à-dire d'en faire autre chose qu'un mapper.
    isLastActive,
  };
}

/**
 * La proposition en attente telle que la fiche la montre : quatre caractères
 * de l'IBAN, le reste en entier (comme le compte confirmé), l'auteur par sa
 * fiche — son nom est résolu par l'application.
 */
function pendingView(entity: LegalEntity): LegalEntityRecord["pendingCreditorAccount"] {
  const pending = entity.pendingCreditorAccount;
  if (pending === null) {
    return null;
  }
  const { account } = pending;
  return {
    id: pending.id,
    last4: pending.last4(),
    bic: account.bic.value,
    holder: account.holder,
    line1: account.address.line1,
    line2: account.address.line2,
    postalCode: account.address.postalCode,
    city: account.address.city,
    countryCode: account.address.countryCode,
    proposedByStaffId: pending.proposedByStaffId,
    proposedAt: pending.proposedAt.toISOString(),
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

/** Ligne → état complet, sans reconstruire l'agrégat. */
function toSnapshot(row: LegalEntityRow, cipher: FieldCipher): LegalEntitySnapshot {
  return {
    id: row.id,
    name: row.name,
    legalForm: row.legalForm,
    siren: row.siren,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    postalCode: row.postalCode,
    city: row.city,
    countryCode: row.countryCode,
    rcs: row.rcs,
    shareCapitalCents: row.shareCapitalCents,
    vatNumber: row.vatNumber,
    ics: row.ics,
    creditorIban: creditorIbanOf(row, cipher),
    creditorBic: row.creditorBic,
    creditorAccountHolder: row.creditorAccountHolder,
    creditorAccountLine1: row.creditorAccountLine1,
    creditorAccountLine2: row.creditorAccountLine2,
    creditorAccountPostalCode: row.creditorAccountPostalCode,
    creditorAccountCity: row.creditorAccountCity,
    creditorAccountCountryCode: row.creditorAccountCountryCode,
    pendingCreditorAccountId: row.pendingCreditorAccountId,
    pendingCreditorIban: openSealed(row.pendingCreditorIbanSealed, cipher),
    pendingCreditorBic: row.pendingCreditorBic,
    pendingCreditorAccountHolder: row.pendingCreditorAccountHolder,
    pendingCreditorAccountLine1: row.pendingCreditorAccountLine1,
    pendingCreditorAccountLine2: row.pendingCreditorAccountLine2,
    pendingCreditorAccountPostalCode: row.pendingCreditorAccountPostalCode,
    pendingCreditorAccountCity: row.pendingCreditorAccountCity,
    pendingCreditorAccountCountryCode: row.pendingCreditorAccountCountryCode,
    pendingCreditorAccountProposedByStaffId: row.pendingCreditorAccountProposedByStaffId,
    pendingCreditorAccountProposedAt: row.pendingCreditorAccountProposedAt,
    version: row.version,
    firstMandateIssuedAt: row.firstMandateIssuedAt,
    logoKey: row.logoKey,
    archivedAt: row.archivedAt,
  };
}

/**
 * État → colonnes d'écriture.
 *
 * 🔴 **Pure et exportée pour être ÉPROUVÉE**, pas par élégance. La liste est
 * explicite — elle doit l'être, `id` et les horodatages n'ayant rien à faire
 * dans un `update` — et une colonne neuve oubliée ici s'écrit **sans erreur** :
 * la commande réussit, l'écran annonce « enregistré », et la relecture rend
 * l'ancienne valeur. C'est arrivé le 2026-09-12 avec les réglages de mandat.
 *
 * Le test qui l'accompagne compare ses clés à celles de l'état, et échoue au
 * prochain champ ajouté à l'agrégat sans l'être ici. C'est la seule façon de
 * transformer un oubli silencieux en rouge.
 */
/**
 * Agrégat → colonnes.
 *
 * ⚠️ **N'écrit jamais la colonne claire** `creditor_iban`, sortie du schéma :
 * seul le scellé porte l'IBAN.
 *
 * 🔴 **N'écrit pas `first_mandate_issued_at`.** Le gel n'a qu'un auteur,
 * `CreditorFreeze`, qui le pose sous verrou dans la transaction de la frappe
 * et fait monter `version`. S'il figurait ici, un geste staff qui a chargé
 * l'entité avant le gel pourrait le remettre à `null`.
 *
 * N'écrit pas `version` : c'est `save` qui la compare et l'incrémente, dans la
 * même requête que ces colonnes. La proposition en attente part, comme le
 * compte confirmé, avec son IBAN scellé.
 */
export function legalEntityColumns(
  snapshot: LegalEntitySnapshot,
  cipher: FieldCipher,
): Omit<
  LegalEntitySnapshot,
  "id" | "creditorIban" | "pendingCreditorIban" | "firstMandateIssuedAt" | "version"
> & {
  readonly creditorIbanSealed: string | null;
  readonly pendingCreditorIbanSealed: string | null;
} {
  return {
    name: snapshot.name,
    legalForm: snapshot.legalForm,
    siren: snapshot.siren,
    rcs: snapshot.rcs,
    vatNumber: snapshot.vatNumber,
    shareCapitalCents: snapshot.shareCapitalCents,
    addressLine1: snapshot.addressLine1,
    addressLine2: snapshot.addressLine2,
    postalCode: snapshot.postalCode,
    city: snapshot.city,
    countryCode: snapshot.countryCode,
    ics: snapshot.ics,
    creditorIbanSealed: sealOrNull(snapshot.creditorIban, cipher),
    creditorBic: snapshot.creditorBic,
    creditorAccountHolder: snapshot.creditorAccountHolder,
    creditorAccountLine1: snapshot.creditorAccountLine1,
    creditorAccountLine2: snapshot.creditorAccountLine2,
    creditorAccountPostalCode: snapshot.creditorAccountPostalCode,
    creditorAccountCity: snapshot.creditorAccountCity,
    creditorAccountCountryCode: snapshot.creditorAccountCountryCode,
    pendingCreditorAccountId: snapshot.pendingCreditorAccountId,
    pendingCreditorIbanSealed: sealOrNull(snapshot.pendingCreditorIban, cipher),
    pendingCreditorBic: snapshot.pendingCreditorBic,
    pendingCreditorAccountHolder: snapshot.pendingCreditorAccountHolder,
    pendingCreditorAccountLine1: snapshot.pendingCreditorAccountLine1,
    pendingCreditorAccountLine2: snapshot.pendingCreditorAccountLine2,
    pendingCreditorAccountPostalCode: snapshot.pendingCreditorAccountPostalCode,
    pendingCreditorAccountCity: snapshot.pendingCreditorAccountCity,
    pendingCreditorAccountCountryCode: snapshot.pendingCreditorAccountCountryCode,
    pendingCreditorAccountProposedByStaffId: snapshot.pendingCreditorAccountProposedByStaffId,
    pendingCreditorAccountProposedAt: snapshot.pendingCreditorAccountProposedAt,
    logoKey: snapshot.logoKey,
    archivedAt: snapshot.archivedAt,
  };
}
