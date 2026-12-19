import type { CounterFicheAudience } from "../../domain/counter-fiche-audience.js";

/**
 * **Changer le public des promotions d'une fiche sans compte, au comptoir**
 * (`documentation/promotions/plan-fiche-comptoir-et-promotions.md`).
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class ChangeCounterFicheAudienceCommand {
  constructor(
    readonly audience: CounterFicheAudience,
    readonly staffUserId: string,
  ) {}
}
