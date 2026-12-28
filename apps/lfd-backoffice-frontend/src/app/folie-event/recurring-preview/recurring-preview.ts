import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type {
  FolieEventPreviewedDateView,
  FolieEventRecurringPreviewView,
} from '@lfd/backoffice-contracts';
import {
  FoldCalloutComponent,
  type FoldCalloutVariant,
  FoldCardComponent,
  FoldElementTitleComponent,
} from 'fold-ng';

import { dayLabel, REASON_LABELS } from '../data/labels';

interface Group {
  readonly key: string;
  readonly title: string;
  readonly variant: FoldCalloutVariant;
  readonly lines: readonly string[];
}

/** **Ce que le changement fera à chaque date**, rangé par ce qui leur arrive. */
@Component({
  selector: 'app-fe-recurring-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldCardComponent, FoldElementTitleComponent],
  templateUrl: './recurring-preview.html',
  styleUrl: './recurring-preview.scss',
})
export class RecurringPreview {
  readonly preview = input.required<FolieEventRecurringPreviewView>();

  readonly groups = computed<readonly Group[]>(() => {
    const { updated, setAside, kept, blocking, daysToPrepare } = this.preview();
    const groups: readonly Group[] = [
      {
        key: 'blocking',
        title: 'Empêchent d’enregistrer : leur jour sortirait du calendrier',
        variant: 'alert',
        lines: blocking.map(dateLine),
      },
      {
        key: 'updated',
        title: 'Vont suivre le changement',
        variant: 'success',
        lines: updated.map(dateLine),
      },
      {
        key: 'setAside',
        title: 'Vont sortir du calendrier et être archivées',
        variant: 'warning',
        lines: setAside.map(dateLine),
      },
      {
        key: 'kept',
        title: 'Ne bougeront pas',
        variant: 'info',
        lines: kept.map(dateLine),
      },
      {
        key: 'toPrepare',
        title: 'Resteront à préparer ensuite',
        variant: 'info',
        lines: daysToPrepare.map(({ day, startTime }) => `${dayLabel(day)}, ${startTime}`),
      },
    ];
    return groups.filter(({ lines }) => lines.length > 0);
  });
}

/** « jeu. 17 déc. 2026, 18:00 · EV-2026-0042 · Déjà publiée ». */
function dateLine({ day, startTime, number, reason }: FolieEventPreviewedDateView): string {
  return [
    ...(day === null
      ? []
      : [startTime === null ? dayLabel(day) : `${dayLabel(day)}, ${startTime}`]),
    number,
    ...(reason === null ? [] : [REASON_LABELS[reason]]),
  ].join(' · ');
}
