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

/** « samedi 23 janvier 2027 à 22:00 ». */
export const formatMoment = (iso: string): string => `${formatNight(iso)} à ${formatHour(iso)}`;
