import type { ProductionPlanArrestFallback } from '@lfd/backoffice-contracts';

/** Une heure dite par rapport à la journée servie : `1` = la veille. */
export interface PlanMoment {
  readonly daysBefore: number;
  readonly time: string;
}

const DAY_BEFORE = 1;
const SAME_DAY = 0;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

/** « 23 h », « 23 h 30 » — l'heure comme l'équipe la dit. */
function spokenTime(time: string): string {
  const [hours = '', minutes = ''] = time.split(':');
  const hour = String(Number(hours));
  return minutes === '00' ? `${hour} h` : `${hour} h ${minutes}`;
}

function spokenDay(daysBefore: number): string {
  switch (daysBefore) {
    case DAY_BEFORE:
      return 'la veille';
    case SAME_DAY:
      return 'le jour même';
    default:
      return `${String(daysBefore)} jours avant`;
  }
}

/** « la veille, 23 h ». */
export function momentLabel(moment: PlanMoment): string {
  return `${spokenDay(moment.daysBefore)}, ${spokenTime(moment.time)}`;
}

/** « la veille à 23 h », dans une phrase. */
export function momentInSentence(moment: PlanMoment): string {
  return `${spokenDay(moment.daysBefore)} à ${spokenTime(moment.time)}`;
}

/** Les minutes depuis le début de la journée servie ; négatives avant elle. */
function minutesFromServiceDay({ daysBefore, time }: PlanMoment): number {
  const [hours = '0', minutes = '0'] = time.split(':');
  return Number(hours) * MINUTES_PER_HOUR + Number(minutes) - daysBefore * MINUTES_PER_DAY;
}

/**
 * Le secours tombe-t-il au plus tard à l'heure d'arrêt ? Alors c'est elle qui
 * compte, et le plan n'attend personne.
 */
export function fallbackWaitsForNobody(
  fallback: ProductionPlanArrestFallback,
  planStop: PlanMoment,
): boolean {
  return minutesFromServiceDay(fallback) <= minutesFromServiceDay(planStop);
}

/**
 * Quand le secours arrête vraiment le plan : la plus tardive de l'heure réglée
 * et de l'heure d'arrêt, la règle du serveur. Sans heure d'arrêt lue, l'heure
 * réglée.
 */
export function effectiveFallback(
  fallback: ProductionPlanArrestFallback,
  planStop: PlanMoment | null,
): PlanMoment {
  return planStop !== null && fallbackWaitsForNobody(fallback, planStop) ? planStop : fallback;
}
