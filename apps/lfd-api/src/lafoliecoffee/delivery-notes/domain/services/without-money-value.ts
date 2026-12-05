import type { SettlementRegime, WithoutMoneyRegime } from "@lfd/contracts";

import { isOfferRegime } from "../../../orders/domain/services/settlement-regime.js";
import type { DeliveryNoteSource } from "../entities/delivery-note.js";
import type { DeliveredCorrectionOutcome } from "./delivered-correction-outcome.js";

/** Ce que vaut le bon d'une commande sans argent, avant et après le geste, TTC en centimes. */
export interface WithoutMoneyValueChange {
  readonly regime: WithoutMoneyRegime;
  readonly valueBeforeCents: number;
  readonly valueAfterCents: number;
}

/**
 * **Ce que l'aperçu dit d'une commande offerte ou interne** : son bon reste à
 * zéro, et ce qui change est ce qu'elle vaut. Avant et après sont lus au même
 * calcul (le livré recomposé, avant l'offre), pour que l'écart ne tienne qu'au
 * geste. `addedCents` : la valeur d'un complément offert né du même geste (un
 * remplacement). `null` pour une commande qui paie.
 */
export function withoutMoneyValueChangeOf(
  regime: SettlementRegime,
  outcome: DeliveredCorrectionOutcome<DeliveryNoteSource>,
  addedCents = 0,
): WithoutMoneyValueChange | null {
  const { offeredValue, offeredValueBefore } = outcome;
  if (!isOfferRegime(regime) || offeredValue === null || offeredValueBefore === null) {
    return null;
  }
  return {
    regime,
    valueBeforeCents: offeredValueBefore.totalCents,
    valueAfterCents: offeredValue.totalCents + addedCents,
  };
}
