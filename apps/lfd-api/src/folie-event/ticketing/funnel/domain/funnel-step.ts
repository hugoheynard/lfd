import { instantToLocal } from "@lfd/contracts";

/** Les étapes que l'écran de l'acheteur signale : il les voit, le serveur non. */
export const SCREEN_FUNNEL_STEPS = ["viewed", "selected"] as const;
/** Les étapes que le serveur compte dans la transaction du geste. */
export const SERVER_FUNNEL_STEPS = ["held", "paying", "paid", "expired", "failed"] as const;
/** Dans l'ordre du parcours. Des valeurs écrites (`funnel_step_known`) : elles gardent leur nom. */
export const FUNNEL_STEPS = [...SCREEN_FUNNEL_STEPS, ...SERVER_FUNNEL_STEPS] as const;

export type ScreenFunnelStep = (typeof SCREEN_FUNNEL_STEPS)[number];
export type ServerFunnelStep = (typeof SERVER_FUNNEL_STEPS)[number];
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

/** L'événement d'une séance, tel que le compteur le range. */
export interface FunnelEvent {
  readonly legalEntityId: string;
  readonly eventId: string;
}

/**
 * **Un passage d'étape** (`plan-e4.md`, § 5.7) : une séance, une étape, un
 * jour de Paris — et personne. Le compteur de cette clé monte d'un.
 */
export interface FunnelPassage extends FunnelEvent {
  readonly sessionId: string;
  readonly step: FunnelStep;
  /** `YYYY-MM-DD`, le jour à Paris de l'instant du geste, jamais celui d'UTC. */
  readonly day: string;
}

/**
 * Les passages d'un geste : une fois par séance qu'il touche, quel que soit le
 * nombre de places — le parcours compte des acheteurs qui avancent, pas des
 * billets. Une sélection de deux séances passe donc deux fois.
 */
export function funnelPassages(
  { legalEntityId, eventId }: FunnelEvent,
  sessionIds: readonly string[],
  step: FunnelStep,
  at: Date,
): readonly FunnelPassage[] {
  const day = instantToLocal(at).day;
  return [...new Set(sessionIds)].map((sessionId) => ({
    legalEntityId,
    eventId,
    sessionId,
    step,
    day,
  }));
}
