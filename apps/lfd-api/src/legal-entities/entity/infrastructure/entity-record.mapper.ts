import type {
  EntityRecord,
  PendingCreditorAccountRecord,
} from "../../channels/readings/entity-records.js";
import type { LegalEntity } from "../domain/entities/legal-entity.js";

/**
 * Agrégat → fiche d'écran de la société.
 *
 * `canCollect` et `missingToCollect` viennent de l'agrégat, jamais d'un calcul
 * refait ici : une seconde définition de « complète » dériverait, et c'est
 * l'écran qui mentirait.
 *
 * `isLastActive` est passé, pas déduit : le mapper voit UNE entité, et « la
 * dernière » est une propriété de l'ensemble.
 */
export function toEntityRecord(entity: LegalEntity, isLastActive: boolean): EntityRecord {
  const snapshot = entity.toPersistence();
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
    // `null` devient `""` : l'absence d'ICS est un état normal et durable, que
    // `missingToCollect` nomme déjà.
    ics: snapshot.ics ?? "",
    // 🔴 Le compte ne sort JAMAIS d'ici en entier : quatre caractères suffisent
    // à reconnaître un compte, la seule question qu'on pose devant une fiche.
    creditorAccountLast4: snapshot.creditorIban?.slice(-4) ?? "",
    creditorBic: snapshot.creditorBic ?? "",
    // Le bloc du RIB ressort EN ENTIER : titulaire et adresse s'impriment sur
    // chaque mandat, et le masquer empêcherait de relire ce qu'on va imprimer.
    creditorAccountHolder: snapshot.creditorAccountHolder ?? "",
    creditorAccountLine1: snapshot.creditorAccountLine1 ?? "",
    creditorAccountLine2: snapshot.creditorAccountLine2 ?? "",
    creditorAccountPostalCode: snapshot.creditorAccountPostalCode ?? "",
    creditorAccountCity: snapshot.creditorAccountCity ?? "",
    creditorAccountCountryCode: snapshot.creditorAccountCountryCode ?? "",
    creditorIdentityFrozen: entity.creditorIdentityFrozen,
    pendingCreditorAccount: pendingRecord(entity),
    archivedAt: snapshot.archivedAt?.toISOString() ?? null,
    canCollect: entity.canCollect(),
    missingToCollect: entity.missingToCollect(),
    // 🔴 Un booléen, jamais `snapshot.logoKey` : une clé qui SORT d'une API est
    // une clé qu'on finit par accepter en ENTRÉE.
    hasLogo: entity.hasLogo,
    isLastActive,
  };
}

/**
 * La proposition en attente : quatre caractères de l'IBAN, le reste en entier,
 * l'auteur par sa fiche — son nom est résolu par l'application.
 */
function pendingRecord(entity: LegalEntity): PendingCreditorAccountRecord | null {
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
