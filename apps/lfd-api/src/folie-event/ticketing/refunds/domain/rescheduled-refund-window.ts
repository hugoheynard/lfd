import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";

/**
 * **Jusqu'à quand se demande le remboursement d'un billet reporté**
 * (`plan-e5.md`, § 6.3 et q5) : jusqu'à la veille de la nouvelle date, à
 * l'heure de Paris — le jour de la séance, la demande est refusée.
 */
export interface RescheduledRefundWindow {
  /** Le dernier jour où la demande se fait (`AAAA-MM-JJ`, à Paris). */
  readonly lastDay: string;
  /** Le premier instant où elle ne se fait plus : minuit, le jour de la séance. */
  readonly closesAt: Date;
}

export function rescheduledRefundWindow(startsAt: Date): RescheduledRefundWindow {
  const { day } = instantToLocal(startsAt);
  // Minuit existe toujours à Paris : les changements d'heure tombent à 2 h et 3 h.
  const closesAt = localToInstant(day, "00:00") ?? startsAt;
  return { lastDay: addDays(day, -1), closesAt };
}
