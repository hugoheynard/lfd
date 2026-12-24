import type {
  FolieEventCompanyView,
  FolieEventDateReason,
  FolieEventEventStatus,
  FolieEventNamedChoice,
  FolieEventRecurringPeriod,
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

/**
 * « du jeu. 19 déc. 2030 au ven. 3 janv. 2031, puis du … », et ses exceptions en nombre : le
 * calendrier les montre.
 */
export function periodsLabel({
  periods,
  exceptions,
}: Pick<FolieEventRecurringPeriod, 'periods' | 'exceptions'>): string {
  const said = periods.map(({ startsOn, endsOn }) =>
    startsOn === endsOn
      ? `le ${dayLabel(startsOn)}`
      : `du ${dayLabel(startsOn)} au ${dayLabel(endsOn)}`,
  );
  const except =
    exceptions.length === 0
      ? ''
      : exceptions.length === 1
        ? ', sauf une exception'
        : `, sauf ${String(exceptions.length)} exceptions`;
  return `${said.join(', puis ')}${except}`;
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

/** Les jours de la semaine, du lundi au dimanche ; la clé est celle du serveur, de 1 à 7. */
export const WEEKDAYS: readonly { readonly value: number; readonly label: string }[] = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mer' },
  { value: 4, label: 'Jeu' },
  { value: 5, label: 'Ven' },
  { value: 6, label: 'Sam' },
  { value: 7, label: 'Dim' },
];

/** « lun–ven », « mer », « lun, mer, ven », « tous les jours ». */
export function weekdaysLabel(weekdays: readonly number[]): string {
  if (weekdays.length === WEEKDAYS.length) {
    return 'tous les jours';
  }
  const name = (day: number) => (WEEKDAYS[day - 1]?.label ?? '').toLowerCase();
  const [first, last] = [weekdays[0], weekdays.at(-1)];
  const inARow = first !== undefined && last !== undefined && last - first === weekdays.length - 1;
  return inARow && weekdays.length > 2
    ? `${name(first)}–${name(last)}`
    : weekdays.map(name).join(', ');
}

/**
 * « lun–ven 17:30 · mer 09:30 », et « toutes les 2 semaines » s'il le faut. Les créneaux d'une
 * même heure se disent ensemble : cinq cours à 9 h 30, un par jour, font « lun–ven 09:30 ».
 */
export function slotsLabel(
  slots: readonly { readonly weekdays: readonly number[]; readonly startTime: string }[],
  everyWeeks: number,
): string {
  const times = [...new Set(slots.map(({ startTime }) => startTime))];
  const said = times.map((time) => {
    const days = slots
      .filter(({ startTime }) => startTime === time)
      .flatMap(({ weekdays }) => weekdays)
      .sort((a, b) => a - b);
    return `${weekdaysLabel(days)} ${time}`;
  });
  return [...said, ...(everyWeeks === 1 ? [] : [`toutes les ${String(everyWeeks)} semaines`])].join(
    ' · ',
  );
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
