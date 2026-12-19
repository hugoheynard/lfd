import type { FunnelStep } from "../domain/funnel-step.js";
import type { FunnelCount } from "../domain/ports/funnel.reader.js";

/** Le total d'une étape, toutes séances et tous jours confondus. */
export interface FolieEventFunnelTotalView {
  readonly step: FunnelStep;
  readonly count: number;
}

/**
 * **Le parcours d'un événement** (`plan-e4.md`, § 5.7) : les totaux par étape,
 * dans l'ordre du parcours et zéros compris, puis le détail par séance et
 * par jour de Paris. Aucune personne n'y figure.
 */
export interface FolieEventFunnelView {
  readonly totals: readonly FolieEventFunnelTotalView[];
  readonly counts: readonly FunnelCount[];
}
