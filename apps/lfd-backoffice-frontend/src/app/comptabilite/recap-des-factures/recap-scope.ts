import { parisToday } from '../../shared/paris-today';

/** La liste continue, du mois en cours en remontant. */
export const ALL_MONTHS = 'tous';
/** Ce que la page montre : un mois (`AAAA-MM`), ou {@link ALL_MONTHS}. */
export type RecapScope = string;

/** Les paramètres d'adresse de la période et de l'entité. */
export const SCOPE_PARAM = 'mois';
export const ENTITY_PARAM = 'entite';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Le mois en cours à Paris : en UTC, la page s'ouvrirait sur le mois d'avant la nuit du 1er. */
export function currentMonth(now: Date = new Date()): string {
  return parisToday(now).slice(0, 7);
}

/**
 * Ce que dit l'adresse. Sans `mois`, un lien qui porte `du` et `au` dans un
 * même mois ouvre ce mois ; une autre borne ouvre la liste continue, sans quoi
 * le lien s'ouvrirait sur un mois vide. Sinon, le mois en cours.
 */
export function scopeFromParams(
  get: (name: string) => string | null,
  today: string = currentMonth(),
): RecapScope {
  const asked = get(SCOPE_PARAM);
  if (asked === ALL_MONTHS) return ALL_MONTHS;
  if (asked !== null && MONTH.test(asked)) return asked > today ? today : asked;
  const [from, to] = [get('du')?.slice(0, 7) ?? '', get('au')?.slice(0, 7) ?? ''];
  if (from === '' && to === '') return today;
  return from === to && MONTH.test(from) && from <= today ? from : ALL_MONTHS;
}

/** Le premier et le dernier jour d'un mois `AAAA-MM`. */
export function monthDays(month: string): { readonly first: string; readonly last: string } {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number];
  const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return { first: `${month}-01`, last: `${month}-${String(length)}` };
}
