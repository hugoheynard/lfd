import type { PaymentStatus } from "@lfd/contracts";

import type { ProductionLineOption } from "../../../../../production/channels/commerce/index.js";
import type { RevisionChange } from "../entities/order-revision.js";
import { preparedLinesOf } from "../../../domain/services/prepared-lines.js";
import type { OrderGiftLine } from "../../../domain/value-objects/gift-line.js";
import { productionOptionsOf } from "../../../domain/services/production-line-options.js";
import type { OrderLineOptionChoice } from "../../../domain/value-objects/order-line-options.js";
import { isOfferRegime, settlementRegimeOf } from "../../../domain/services/settlement-regime.js";
import type { IntendedSettlement } from "../../../domain/value-objects/intended-settlement.js";
import {
  isSettledOutsideUs,
  type SettlementVenue,
} from "../../../domain/value-objects/settlement-venue.js";

/**
 * **Changer les quantités d'une commande inscrite** (A2,
 * `documentation/commandes/modification/modifier-une-commande.md`,
 * § 2.4 « Après l'inscription ») — pur. « À partir du moment où c'est parti en prod, c'est de la
 * quantité » (Hugo, 2026-10-25) : après l'arrêt du plan, l'équipe seule
 * change les quantités (≥ 1) des lignes d'une commande au compte. Ni date,
 * ni mode, ni lieu, ni article, ni rien d'autre — et pas les particuliers,
 * dont la carte n'a pas de révision (M2 non bâti).
 */

/** Jusqu'où une révision va, vue du commerce : la règle d'avant, ou les quantités après l'arrêt. */
export type RevisionScope = "full" | "quantities";

/** L'explication dite à l'équipe quand seules les quantités se modifient. */
export const QUANTITIES_ONLY_NOTE =
  "Le plan du fournil est arrêté pour cette commande : seules les quantités des articles déjà commandés se modifient " +
  "(au moins 1 chacun). La date, l'acheminement, la note et les articles ne changent plus ; " +
  "pour retirer un article, laissez-en 1 ou annulez la commande.";

/**
 * § 7 : l'équipe, et une commande sans carte à suivre — au compte (`account`),
 * réglée hors de chez nous (`isSettledOutsideUs` : la caisse de la boutique
 * encaisse le total du jour du retrait, ou l'écart d'un prépayé ; une
 * application tierce, le sien), ou offerte (`offered`, rien n'est dû). Rien d'autre.
 */
export function quantitiesAfterArrestAllowed(
  actorKind: "customer" | "staff",
  paymentStatus: PaymentStatus,
  totalCents: number,
  venue: SettlementVenue | null,
  offered: boolean,
  intended: IntendedSettlement | null,
): boolean {
  const regime = settlementRegimeOf(paymentStatus, totalCents, venue, offered, intended);
  return (
    actorKind === "staff" &&
    (regime === "account" || isSettledOutsideUs(venue) || isOfferRegime(regime))
  );
}

/** Une ligne de la composition révisée. */
interface RevisedLine {
  readonly sku: string;
  readonly quantity: number;
  readonly optionChoices: readonly OrderLineOptionChoice[];
}

/** Ce que la règle lit d'une révision : ses changements et sa composition (un `OrderRevisionToSave`). */
export interface QuantitiesRevision {
  readonly changes: readonly RevisionChange[];
  readonly state: {
    readonly lines: readonly RevisedLine[];
    /** Le cadeau rangé à part ; absent : aucun, ou une ligne de `lines`. */
    readonly gift?: Pick<OrderGiftLine, "sku" | "quantity">;
  };
}

/**
 * La révision ne change QUE des quantités : le seul changement est `lines`,
 * mêmes articles, chacun au moins 1. La clé (jour, commande, article) du
 * colisage ne bouge donc jamais (§ 7, B1). Le cadeau rangé à part suit la même
 * règle : il ne peut ni apparaître ni disparaître.
 *
 * @param previous les lignes de la commande avant la révision.
 * @param previousGift son cadeau rangé à part, s'il y en a un.
 */
export function isQuantitiesOnly(
  previous: readonly { readonly sku: string }[],
  revision: QuantitiesRevision,
  previousGift?: { readonly sku: string },
): boolean {
  if (
    !revision.changes.every((change) => change === "lines") ||
    previousGift?.sku !== revision.state.gift?.sku
  ) {
    return false;
  }
  const before = new Set(previous.map((line) => line.sku));
  const after = revision.state.lines;
  return (
    // Les articles DISTINCTS : un doublon de A ne remplace pas B (vérifié le 2026-10-25).
    new Set(after.map((line) => line.sku)).size === before.size &&
    after.every((line) => before.has(line.sku) && line.quantity >= 1)
  );
}

/**
 * La composition révisée, telle que les ateliers la reçoivent : un article,
 * son dû, cadeau compris (`preparedLinesOf`), et ses options à jour. Changer les options d'une commande inscrite
 * est permis comme changer une quantité (décision du 2026-11-27,
 * `plan-options-de-commande.md`, § 4) : elles prennent ce même chemin.
 */
export function revisedQuantitiesOf(revision: QuantitiesRevision): readonly RevisedWorkshopLine[] {
  const { lines, gift } = revision.state;
  const offered: RevisedLine | null =
    gift === undefined ? null : { sku: gift.sku, quantity: gift.quantity, optionChoices: [] };
  return preparedLinesOf(lines, offered).map((line) => ({
    sku: line.sku,
    quantity: line.quantity,
    options: productionOptionsOf(line.optionChoices),
  }));
}

/** Une ligne révisée, pour le fournil et le colisage. */
export interface RevisedWorkshopLine {
  readonly sku: string;
  readonly quantity: number;
  readonly options: readonly ProductionLineOption[];
}
