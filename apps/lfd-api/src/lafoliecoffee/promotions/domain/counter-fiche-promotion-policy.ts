import {
  DEFAULT_COUNTER_FICHE_AUDIENCE,
  type CounterFicheAudience,
} from "./counter-fiche-audience.js";
import { CounterFicheAudienceUnchangedError } from "./errors/counter-fiche-policy-errors.js";
import { CounterFicheAudienceChangedFact } from "./events/counter-fiche-audience-changed.fact.js";

/** Ce que l'agrégat tient, tel qu'il se relit. */
export interface CounterFichePromotionPolicyState {
  readonly audience: CounterFicheAudience;
  /** Le nombre de changements faits : 0 pour la ligne posée par la migration. */
  readonly revision: number;
  readonly changedAt: Date | null;
  readonly changedByStaffId: string | null;
}

/**
 * **Le réglage des fiches du comptoir** — une ligne
 * (`documentation/promotions/plan-fiche-comptoir-et-promotions.md`, § 7, S6).
 *
 * Son seul geste, {@link change}, refuse de poser la valeur déjà en vigueur
 * et porte le fait qui le dit — avant, après, qui, quand : l'adaptateur écrit
 * la ligne depuis ce fait, et le fait dans la boîte d'envoi, dans la même
 * transaction. Le réglage ne vaut que pour les
 * saisies faites APRÈS : une commande garde le public figé à sa saisie.
 */
export class CounterFichePromotionPolicy {
  private constructor(
    private readonly state: CounterFichePromotionPolicyState,
    /** Le fait du dernier changement, `null` pour un réglage relu. */
    readonly changed: CounterFicheAudienceChangedFact | null,
  ) {}

  /** Relit le réglage ; `null` (ligne absente) vaut le défaut, jamais changé. */
  static rehydrate(state: CounterFichePromotionPolicyState | null): CounterFichePromotionPolicy {
    return new CounterFichePromotionPolicy(
      state ?? {
        audience: DEFAULT_COUNTER_FICHE_AUDIENCE,
        revision: 0,
        changedAt: null,
        changedByStaffId: null,
      },
      null,
    );
  }

  get audience(): CounterFicheAudience {
    return this.state.audience;
  }

  /**
   * Pose `to`, au nom de `byStaffId`, à l'instant `at`.
   *
   * @throws {CounterFicheAudienceUnchangedError} le réglage dit déjà `to`.
   */
  change(to: CounterFicheAudience, byStaffId: string, at: Date): CounterFichePromotionPolicy {
    if (to === this.state.audience) {
      throw new CounterFicheAudienceUnchangedError(to);
    }
    const revision = this.state.revision + 1;
    return new CounterFichePromotionPolicy(
      { audience: to, revision, changedAt: at, changedByStaffId: byStaffId },
      new CounterFicheAudienceChangedFact(revision, this.state.audience, to, byStaffId, at),
    );
  }
}
