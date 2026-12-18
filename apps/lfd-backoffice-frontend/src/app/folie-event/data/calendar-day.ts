import type { FolieEventCalendarDayView } from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant } from 'fold-ng';

import { STATUS_LABELS, STATUS_VARIANTS } from './labels';

export interface DayState {
  readonly label: string;
  readonly variant: FoldBadgeVariant;
}

/** Où en est un jour du calendrier, en un mot. */
export function dayState({
  date,
  skipped,
  past,
  startTimeExists,
}: FolieEventCalendarDayView): DayState {
  if (skipped) {
    return { label: 'Sauté', variant: 'neutral' };
  }
  if (date !== null) {
    return { label: STATUS_LABELS[date.status], variant: STATUS_VARIANTS[date.status] };
  }
  if (past) {
    return { label: 'Passé', variant: 'neutral' };
  }
  return startTimeExists
    ? { label: 'À préparer', variant: 'info' }
    : { label: 'Heure inexistante', variant: 'alert' };
}

/** Ce qu'il faut savoir de plus : ajouté, déplacé, retouché, sorti de la période. */
export function dayNotes({
  added,
  outOfPeriod,
  date,
}: FolieEventCalendarDayView): readonly string[] {
  return [
    ...(added ? ['ajouté'] : []),
    ...(outOfPeriod ? ['hors période'] : []),
    ...(date !== null && date.movedTo !== null ? ['déplacé'] : []),
    ...(date?.handEdited === true ? ['modifié à la main'] : []),
  ];
}

/** Les jours que « Préparer » créerait. */
export function daysToPrepare(
  days: readonly FolieEventCalendarDayView[],
): readonly FolieEventCalendarDayView[] {
  return days.filter(({ date, skipped, past }) => date === null && !skipped && !past);
}
