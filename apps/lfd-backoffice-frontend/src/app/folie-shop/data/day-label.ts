import { parisToday } from '../../shared/paris-today';

const DAY = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const TIME = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short', timeZone: 'Europe/Paris' });
const FIRST_OF_MONTH = '1';

/**
 * Un jour `AAAA-MM-JJ` en toutes lettres : « 1er décembre 2026 ». `Intl` écrit
 * « 1 décembre ». C'est un jour, pas un instant : il ne se décale pas.
 *
 * Toute date longue de la Folie Shop passe par ici.
 */
export function dayLabel(day: string): string {
  return DAY.formatToParts(new Date(`${day}T00:00:00Z`))
    .map(({ type, value }) => (type === 'day' && value === FIRST_OF_MONTH ? '1er' : value))
    .join('');
}

/** Le jour de Paris d'un instant : « 10 mars 2026 ». */
export function instantDayLabel(instant: string): string {
  return dayLabel(parisToday(new Date(instant)));
}

/** Un instant, à l'heure de Paris : « 1er mars 2026 à 09:30 ». */
export function momentLabel(instant: string): string {
  return `${instantDayLabel(instant)} à ${TIME.format(new Date(instant))}`;
}
