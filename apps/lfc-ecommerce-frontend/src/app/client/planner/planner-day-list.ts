/**
 * **Une liste de jours dite en toutes lettres** — « lundi 7 », « dimanche 6
 * et lundi 7 », « samedi 5, dimanche 6 et lundi 7 ». Le mois n'est dit que si
 * les jours n'en partagent pas un seul (« mercredi 31 décembre et jeudi
 * 1er janvier ») ; en français, le premier du mois s'écrit « 1er ».
 *
 * Les jours sont des dates `AAAA-MM-JJ`, lues sans fuseau (midi UTC).
 */
export function dayList(days: readonly string[], locale: string): string {
  const months = new Set(days.map((day) => day.slice(0, 7)));
  const withMonth = months.size > 1;
  const parts = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const named = days.map((day) => {
    const found = parts.formatToParts(new Date(`${day}T12:00:00.000Z`));
    const part = (type: Intl.DateTimeFormatPartTypes): string =>
      found.find((entry) => entry.type === type)?.value ?? '';
    const number = part('day');
    const dayNumber = locale.startsWith('fr') && number === '1' ? '1er' : number;
    return [part('weekday'), dayNumber, withMonth ? part('month') : '']
      .filter((word) => word !== '')
      .join(' ');
  });
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(named);
}
