import type { ProductionForecastDay } from '@lfd/backoffice-contracts';

const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long' });
const TIME = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
});

/** « lundi à 23:00 », à l'heure de Paris. */
function momentOf(at: Date): string {
  return `${WEEKDAY.format(at)} à ${TIME.format(at)}`;
}

/**
 * **L'arrêt automatique encore à venir** de la journée que le bouton du soir
 * viserait, dit sur le bouton (Hugo, 2026-10-21 —
 * `fournil/arret-du-plan.md` §5).
 *
 * Avant cet instant (la fin du rattrapage de l'heure limite générale), le
 * serveur refuse un arrêt à la main : le bouton ne le propose pas, il dit
 * quand le plan s'arrêtera seul. `null` quand l'instant est passé ou qu'il
 * n'y en a pas (aucune heure limite posée) — l'arrêt à la main reste ouvert,
 * pour rattraper un arrêt automatique qui n'a pas abouti.
 *
 * À l'heure de Paris, quel que soit le fuseau du poste : c'est l'heure de la
 * maison, celle que l'écran des réglages affiche.
 */
export function autoCloseAheadLabel(closesAt: string | null, now: Date): string | null {
  if (closesAt === null) {
    return null;
  }
  const at = new Date(closesAt);
  if (at.getTime() <= now.getTime()) {
    return null;
  }
  return `Arrêt automatique ${momentOf(at)}`;
}

/** Ce qu'une journée dit de son arrêt. */
type ArrestTimes = Pick<ProductionForecastDay, 'closesAt' | 'manualArrest'>;

/** Le secours encore à venir : « mardi à 05:00 », ou `null` s'il n'y en a pas. */
export function fallbackMoment(day: ArrestTimes): string | null {
  const at = day.manualArrest?.fallbackAt ?? null;
  return at === null ? null : momentOf(new Date(at));
}

/**
 * **Où en est un plan qui s'arrête à la main** : à partir de quand il peut
 * l'être, puis, l'heure passée, qu'il attend et quand le secours sonne. `null`
 * en automatique, et une fois le secours passé : la colonne dit alors son retard.
 */
export function manualArrestLabel(day: ArrestTimes, now: Date): string | null {
  const { manualArrest, closesAt } = day;
  if (manualArrest === undefined) {
    return null;
  }
  if (manualArrest.awaiting) {
    const fallback = fallbackMoment(day);
    return fallback === null ? 'À arrêter à la main' : `À arrêter. Arrêt de secours ${fallback}`;
  }
  return autoCloseAheadLabel(closesAt, now) === null || closesAt === null
    ? null
    : `À arrêter à la main, à partir de ${momentOf(new Date(closesAt))}`;
}
