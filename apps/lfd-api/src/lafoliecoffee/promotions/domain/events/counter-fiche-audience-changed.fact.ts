import type { DurableEvent, DurableFact } from "../../../../platform/outbox/durable-event.js";
import type { CounterFicheAudience } from "../counter-fiche-audience.js";

/** Nom STABLE du fait — une valeur écrite, elle ne se renomme pas. */
export const COUNTER_FICHE_AUDIENCE_CHANGED = "promotion.counter_fiche_audience_changed";

/**
 * **Le public des promotions d'une fiche du comptoir a changé** : avant,
 * après, qui et quand. Écrit dans la boîte d'envoi dans la transaction qui
 * écrit le réglage ; la clé porte le numéro du changement, un même changement
 * ne s'écrit donc qu'une fois.
 */
export class CounterFicheAudienceChangedFact implements DurableEvent {
  constructor(
    readonly revision: number,
    readonly from: CounterFicheAudience,
    readonly to: CounterFicheAudience,
    readonly byStaffId: string,
    readonly at: Date,
  ) {}

  durableFact(): DurableFact {
    return {
      type: COUNTER_FICHE_AUDIENCE_CHANGED,
      key: `${COUNTER_FICHE_AUDIENCE_CHANGED}:${this.revision}`,
      payload: {
        from: this.from,
        to: this.to,
        byStaffId: this.byStaffId,
        at: this.at.toISOString(),
      },
    };
  }
}
