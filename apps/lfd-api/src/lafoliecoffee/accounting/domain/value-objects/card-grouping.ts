import { InvalidCardGroupingError } from "../errors/invalid-card-grouping.error.js";

/**
 * **Comment se facturent les paiements par carte d'un pro**
 * (`plan-facture-carte-regroupee.md`, § 1, § 3.1) : une facture acquittée par
 * commande, ou une seule par période de son mode de facturation. Des
 * VALEURS : elles vivent en base.
 */
export type CardGrouping = "per_order" | "per_period";

export const CARD_GROUPING_VALUES: readonly CardGrouping[] = ["per_order", "per_period"];

/** Le réglage d'un payeur qui n'a jamais rien changé : une facture par commande. */
export const DEFAULT_CARD_GROUPING: CardGrouping = "per_order";

/** Le réglage tel que la comptabilité le lit dans un refus. */
export const CARD_GROUPING_LABELS: Readonly<Record<CardGrouping, string>> = {
  per_order: "une facture à chaque commande",
  per_period: "la facture regroupée par période",
};

/** La longueur d'un motif : une phrase, pas une note. */
export const CARD_GROUPING_REASON_MAX = 500;

/**
 * Relit un réglage persisté ou reçu : une valeur inconnue est refusée, jamais
 * prise pour la facture par commande.
 *
 * @throws {InvalidCardGroupingError} ni `per_order` ni `per_period`.
 */
export function cardGroupingOf(raw: string): CardGrouping {
  const grouping = CARD_GROUPING_VALUES.find((known) => known === raw);
  if (grouping === undefined) {
    throw new InvalidCardGroupingError(raw);
  }
  return grouping;
}
