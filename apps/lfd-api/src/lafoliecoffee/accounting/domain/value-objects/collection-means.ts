import { InvalidCollectionMeansError } from "../errors/invalid-collection-means.error.js";

/**
 * **Comment un payeur au compte règle** (plan
 * `le-paiement-par-virement.md`, V1) : par prélèvement SEPA, par virement à
 * réception de facture, ou par carte sur le lien de paiement ouvert pour
 * chaque facture (`plan-facture-payee-par-lien.md`, I2). Des VALEURS : elles
 * vivent en base.
 */
export type CollectionMeans = "sepa_debit" | "bank_transfer" | "card_link";

export const COLLECTION_MEANS_VALUES: readonly CollectionMeans[] = [
  "sepa_debit",
  "bank_transfer",
  "card_link",
];

/** Le moyen d'un payeur qui n'a jamais rien changé : le prélèvement, comme avant T1. */
export const DEFAULT_COLLECTION_MEANS: CollectionMeans = "sepa_debit";

/** Le moyen tel que la comptabilité le lit dans un refus. */
export const COLLECTION_MEANS_LABELS: Readonly<Record<CollectionMeans, string>> = {
  sepa_debit: "prélèvement SEPA",
  bank_transfer: "virement bancaire",
  card_link: "carte bancaire, par lien",
};

/**
 * Un moyen que rien ne prélève : la facture se règle par le payeur lui-même,
 * virement ou carte sur son lien. Exhaustif : un quatrième moyen ne compile
 * pas sans se ranger ici.
 */
export function isSelfPaidMeans(means: CollectionMeans): boolean {
  switch (means) {
    case "sepa_debit":
      return false;
    case "bank_transfer":
    case "card_link":
      return true;
  }
}

/** La longueur d'un motif : une phrase, pas une note. */
export const COLLECTION_MEANS_REASON_MAX = 500;

/**
 * Relit un moyen persisté ou reçu : une valeur inconnue est refusée, jamais
 * prise pour le prélèvement.
 *
 * @throws {InvalidCollectionMeansError} aucun des moyens connus.
 */
export function collectionMeansOf(raw: string): CollectionMeans {
  const means = COLLECTION_MEANS_VALUES.find((known) => known === raw);
  if (means === undefined) {
    throw new InvalidCollectionMeansError(raw);
  }
  return means;
}
