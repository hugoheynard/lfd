import type { FieldCipher } from "../../../platform/crypto/field-cipher.js";
import type { LegalEntity as LegalEntityRow } from "../../../platform/database/client/client.js";
import { LegalEntity } from "../domain/entities/legal-entity.js";
import type { LegalEntitySnapshot } from "../domain/entities/legal-entity-snapshot.js";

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
 * Agrégat → colonnes.
 *
 * 🔴 **Pure et exportée pour être éprouvée** : la liste est explicite, et une
 * colonne neuve oubliée ici s'écrirait sans erreur — la commande réussit et la
 * relecture rend l'ancienne valeur. Le test compare ses clés à celles de l'état.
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
