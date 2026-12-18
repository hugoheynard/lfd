import type { NamedPayer } from "../entities/payer-billing-mode-history.js";
import { BillingPayerNotFoundError } from "../errors/billing-mode-errors.js";
import {
  CardLinkWithoutAccountTermsError,
  CounterPayerDirectDebitRefusedError,
  NotACollectionMeansPayerError,
  PublicPayerCardLinkRefusedError,
  PublicPayerDirectDebitRefusedError,
  PublicPayerMeansCancelRefusedError,
} from "../errors/collection-means-errors.js";
import type { PayerStanding } from "../ports/payer-standing.reader.js";
import {
  COLLECTION_MEANS_VALUES,
  type CollectionMeans,
} from "../value-objects/collection-means.js";
import { billingFollowAt } from "./billed-payer.js";

/**
 * **Qui porte le moyen d'un compte à `at`** (V1) : le principal qu'il suit en
 * `billing` à cet instant, sinon lui-même — le même payeur que
 * `billedPayerOf` désignerait pour une commande passée à `at`.
 * `followed` nomme ce principal ; `null` : le compte règle seul.
 */
export function collectionMeansPayerOf(
  standing: PayerStanding,
  at: Date,
): { readonly payer: NamedPayer; readonly followed: boolean } {
  const follow = billingFollowAt(standing.companyId, at, standing.follows);
  if (follow !== null && follow.payerId !== standing.companyId) {
    return { payer: { id: follow.payerId, name: follow.payerName }, followed: true };
  }
  return { payer: { id: standing.companyId, name: standing.name }, followed: false };
}

/**
 * Le moyen ne se change que sur un payeur : un site qui suit la facturation
 * de son principal prend le moyen du principal (V1).
 *
 * @throws {BillingPayerNotFoundError} le compte n'existe pas.
 * @throws {NotACollectionMeansPayerError} le compte est facturé chez un autre.
 */
export function requireCollectionMeansPayer(
  companyId: string,
  standing: PayerStanding | null,
  at: Date,
): NamedPayer {
  if (standing === null) {
    throw new BillingPayerNotFoundError(companyId);
  }
  const { payer, followed } = collectionMeansPayerOf(standing, at);
  if (followed) {
    throw new NotACollectionMeansPayerError(standing.name, payer.name);
  }
  return payer;
}

/**
 * Les moyens permis au payeur, à l'écriture, quel que soit l'auteur du geste :
 *
 * - le prélèvement est refusé à un organisme public, et à un compte ouvert au
 *   comptoir tant qu'il n'est pas converti (`plan-comptes-du-comptoir.md`,
 *   § 3.2) ;
 * - la carte par lien est refusée à un organisme public (Chorus), et à un
 *   payeur qui ne commande pas au compte : l'ordre est d'accorder le crédit,
 *   puis de la choisir (décidé par Hugo le 2026-12-18) ;
 * - le virement est toujours permis.
 *
 * La fiche lit la même règle ({@link allowedMeansFor}) pour guider l'ordre.
 *
 * @throws {PublicPayerDirectDebitRefusedError}
 * @throws {CounterPayerDirectDebitRefusedError}
 * @throws {PublicPayerCardLinkRefusedError}
 * @throws {CardLinkWithoutAccountTermsError}
 */
export function ensureMeansAllowedFor(standing: PayerStanding, means: CollectionMeans): void {
  const refusal = meansRefusalOf(standing, means);
  if (refusal !== null) {
    throw refusal;
  }
}

/** Les moyens que {@link ensureMeansAllowedFor} laisse passer, dans l'ordre du catalogue. */
export function allowedMeansFor(standing: PayerStanding): readonly CollectionMeans[] {
  return COLLECTION_MEANS_VALUES.filter((means) => meansRefusalOf(standing, means) === null);
}

type MeansRefusal =
  | PublicPayerDirectDebitRefusedError
  | CounterPayerDirectDebitRefusedError
  | PublicPayerCardLinkRefusedError
  | CardLinkWithoutAccountTermsError;

function meansRefusalOf(standing: PayerStanding, means: CollectionMeans): MeansRefusal | null {
  switch (means) {
    case "sepa_debit":
      if (standing.public) {
        return new PublicPayerDirectDebitRefusedError(standing.name);
      }
      return standing.counterOpened === true
        ? new CounterPayerDirectDebitRefusedError(standing.name)
        : null;
    case "card_link":
      if (standing.public) {
        return new PublicPayerCardLinkRefusedError(standing.name);
      }
      return standing.onAccount === true
        ? null
        : new CardLinkWithoutAccountTermsError(standing.name);
    case "bank_transfer":
      return null;
    default: {
      const unknown: never = means;
      return unknown;
    }
  }
}

/**
 * Un organisme public n'annule pas de moyen programmé : il n'a que le
 * virement, et l'annuler le rendrait au prélèvement.
 *
 * @throws {PublicPayerMeansCancelRefusedError}
 */
export function ensureMeansCancellableFor(standing: PayerStanding): void {
  if (standing.public) {
    throw new PublicPayerMeansCancelRefusedError(standing.name);
  }
}
