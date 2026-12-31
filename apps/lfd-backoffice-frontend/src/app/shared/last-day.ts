import { businessDayStart } from './business-day';
import { parisToday } from './paris-today';

/** Le plus grand écart entre minuit à Paris et minuit UTC, en été. */
const UTC_MIDNIGHT_MARGIN_MS = 2 * 60 * 60 * 1000;

const DAY = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeZone: 'Europe/Paris' });

/** La veille de l'instant de fin, quelque part dans son dernier jour. */
function lastMoment(end: string): Date {
  const at = new Date(end);
  const atUtcMidnight = at.toISOString().endsWith('T00:00:00.000Z');
  return new Date(at.getTime() - 1 - (atUtcMidnight ? UTC_MIDNIGHT_MARGIN_MS : 0));
}

/**
 * **Le dernier jour où un tarif s'applique**, `AAAA-MM-JJ`, d'après sa fin.
 *
 * La fin d'une période de tarif est EXCLUE : « au 31 décembre » s'arrête à
 * minuit, au début du 31. L'écran montre donc le 30, sans quoi il annonce un
 * jour que la caisse facture déjà au catalogue. Une fin en milieu de journée
 * garde son jour ; une fin à minuit UTC, telle que les tarifs du début en
 * portent, se lit comme minuit à Paris.
 */
export function lastDayOf(end: string): string {
  return parisToday(lastMoment(end));
}

/** « 30/12/2026 inclus » : le dernier jour d'un tarif, tel qu'il se lit. */
export function lastDayLabel(end: string): string {
  return `${DAY.format(lastMoment(end))} inclus`;
}

/** « du 01/01/2026 au 30/12/2026 inclus », ou « depuis le 01/01/2026, sans fin ». */
export function tariffPeriod(from: string, end: string | null): string {
  const start = DAY.format(new Date(from));
  return end === null ? `depuis le ${start}, sans fin` : `du ${start} au ${lastDayLabel(end)}`;
}

/**
 * Ce que dit un champ de fin pendant la saisie : le jour choisi n'est plus au
 * tarif. `day` est le jour du champ, vide tant que rien n'est choisi.
 */
export function endDayHint(day: string): string {
  const end = businessDayStart(day);
  return end === null
    ? 'Le premier jour où ces prix ne s’appliquent plus.'
    : `Ces prix s’appliquent jusqu’au ${lastDayLabel(end)}.`;
}
