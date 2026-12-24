import type {
  FolieEventCompanyView,
  FolieEventDateReason,
  FolieEventEventStatus,
  FolieEventNamedChoice,
} from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant } from 'fold-ng';

const ZONE = 'Europe/Paris';
const DAY = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const START = new Intl.DateTimeFormat('fr-FR', {
  timeZone: ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long' });

const atNoon = (day: string): Date => new Date(`${day}T12:00:00.000Z`);

/** « jeu. 17 déc. 2026 ». */
export function dayLabel(day: string): string {
  return DAY.format(atNoon(day));
}

/** « jeudi ». */
export function weekdayLabel(day: string): string {
  return WEEKDAY.format(atNoon(day));
}

/** Un instant, à l'heure de Paris quel que soit l'appareil. */
export function startLabel(iso: string | null): string {
  return iso === null ? 'Sans séance' : START.format(new Date(iso));
}

export const STATUS_LABELS: Readonly<Record<FolieEventEventStatus, string>> = {
  draft: 'Brouillon',
  published: 'Publié',
  paused: 'Suspendu',
  cancelled: 'Annulé',
  archived: 'Archivé',
};

export const STATUS_VARIANTS: Readonly<Record<FolieEventEventStatus, FoldBadgeVariant>> = {
  draft: 'neutral',
  published: 'success',
  paused: 'warning',
  cancelled: 'alert',
  archived: 'neutral',
};

/** Pourquoi une date ne suit pas son rendez-vous. */
export const REASON_LABELS: Readonly<Record<FolieEventDateReason, string>> = {
  hand_edited: 'Modifiée à la main',
  published: 'Déjà publiée',
  paused: 'Suspendue',
  cancelled: 'Annulée',
};

export function choiceLabel(choice: FolieEventNamedChoice | null): string {
  if (choice === null) {
    return '—';
  }
  return choice.archived ? `${choice.name} (archivé)` : choice.name;
}

/** « Tous les jeudis » ou « Un jeudi toutes les 2 semaines ». */
export function cadenceLabel(startsOn: string, everyWeeks: number): string {
  const weekday = weekdayLabel(startsOn);
  return everyWeeks === 1
    ? `Tous les ${weekday}s`
    : `Un ${weekday} toutes les ${String(everyWeeks)} semaines`;
}

export function companyName(
  companies: readonly Pick<FolieEventCompanyView, 'id' | 'name'>[],
  id: string,
): string {
  return companies.find((company) => company.id === id)?.name ?? 'Société inconnue';
}

interface Option<T> {
  readonly value: T;
  readonly label: string;
}

/** Les sociétés où l'on peut encore créer. */
export function companyOptions(
  companies: readonly FolieEventCompanyView[],
): readonly Option<string>[] {
  return companies
    .filter(({ archived }) => !archived)
    .map(({ id, name }) => ({ value: id, label: name }));
}

/** Les choix en service, et celui déjà tenu même s'il est archivé : la fiche ne le perd pas. */
export function choiceOptions(
  choices: readonly { readonly id: string; readonly name: string }[],
  held: FolieEventNamedChoice | null,
): readonly Option<string>[] {
  const options = choices.map(({ id, name }) => ({ value: id, label: name }));
  return held === null || options.some(({ value }) => value === held.id)
    ? options
    : [...options, { value: held.id, label: choiceLabel(held) }];
}
