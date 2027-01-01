/** L'heure du lieu, jamais celle du téléphone : le serveur et le navigateur rendent la même. */
const VENUE_TIME_ZONE = 'Europe/Paris';
const CENTS_PER_EURO = 100;

const NIGHT = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'full',
  timeZone: VENUE_TIME_ZONE,
});
const HOUR = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: VENUE_TIME_ZONE,
});
const PRICE = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

/** Un jour sans heure (`AAAA-MM-JJ`) : midi UTC est le même jour à Paris. */
export const formatDay = (day: string): string => NIGHT.format(new Date(`${day}T12:00:00Z`));
export const formatNight = (iso: string): string => NIGHT.format(new Date(iso));
export const formatHour = (iso: string): string => HOUR.format(new Date(iso));
export const formatPrice = (cents: number): string =>
  cents === 0 ? 'Gratuit' : PRICE.format(cents / CENTS_PER_EURO);

const EUROS = /^(\d{1,6})(?:[.,](\d{1,2}))?$/u;

/** « 12,50 » → 1250 ; `null` : illisible. Sans flottant. */
export function centsOf(typed: string): number | null {
  const match = EUROS.exec(typed.replace(/\s|€/gu, ''));
  return match === null
    ? null
    : Number(match[1]) * CENTS_PER_EURO + Number((match[2] ?? '').padEnd(2, '0'));
}

/** « Samedi 23 janvier 2027, 22:00 », la ligne au-dessus d'un titre d'affiche. */
export const formatPoster = (iso: string): string => {
  const night = formatNight(iso);
  return `${night.charAt(0).toUpperCase()}${night.slice(1)}, ${formatHour(iso)}`;
};

/** « samedi 23 janvier 2027 à 22:00 ». */
export const formatMoment = (iso: string): string => `${formatNight(iso)} à ${formatHour(iso)}`;
