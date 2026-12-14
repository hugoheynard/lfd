import type { FolieShopCollectionSchedule } from '@lfd/backoffice-contracts';

/** Où en est la fenêtre d'une collection, à un instant donné. */
export type CollectionWindowState = 'live' | 'scheduled' | 'ended';

/** Les mots de l'écran, pour une collection en service. */
export const WINDOW_STATE_LABELS: Readonly<Record<CollectionWindowState, string>> = {
  live: 'Visible maintenant',
  scheduled: 'Programmée',
  ended: 'Terminée',
};

/**
 * La place de `now` dans la fenêtre : avant le début, programmée ; à la fin
 * ou après, terminée ; entre les deux (bords ouverts compris), visible. La
 * même règle que la lecture publiée (`isCollectionOnShow`), mais lue à
 * l'horloge du navigateur : l'écran la dit **à titre indicatif**, le serveur
 * reste juge. Une collection archivée ne se montre jamais, quelle que soit
 * sa fenêtre : c'est à l'appelant de le dire.
 */
export function windowState(
  schedule: FolieShopCollectionSchedule,
  now: number,
): CollectionWindowState {
  if (schedule.startsAt !== null && now < Date.parse(schedule.startsAt)) {
    return 'scheduled';
  }
  if (schedule.endsAt !== null && now >= Date.parse(schedule.endsAt)) {
    return 'ended';
  }
  return 'live';
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Un instant ISO → la valeur d'un champ `datetime-local` (« 2026-12-24T18:00 »),
 * à l'heure du navigateur ; `''` pour un bord ouvert.
 */
export function localInputOf(iso: string | null): string {
  if (iso === null) {
    return '';
  }
  const at = new Date(iso);
  return (
    `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}` +
    `T${pad(at.getHours())}:${pad(at.getMinutes())}`
  );
}

/**
 * La valeur d'un champ `datetime-local` → un instant ISO ; `null` pour un
 * champ vide (bord ouvert) ou illisible. Une date-heure sans fuseau se lit à
 * l'heure locale (ECMAScript), celle de la personne qui la saisit.
 */
export function isoOfLocalInput(raw: string): string | null {
  const value = raw.trim();
  if (value === '') {
    return null;
  }
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

/** « 24/12/2026 18:00 », à l'heure du navigateur ; `null` pour un bord ouvert. */
export function instantLabel(iso: string | null): string | null {
  return iso === null
    ? null
    : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(
        new Date(iso),
      );
}
