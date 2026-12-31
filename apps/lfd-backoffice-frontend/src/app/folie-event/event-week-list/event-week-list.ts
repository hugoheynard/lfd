import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
} from '@angular/core';
import type { FolieEventCompanyView, FolieEventEventRowView } from '@lfd/backoffice-contracts';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import {
  type FoldBadgeVariant,
  FoldBadgeComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldIconComponent,
  FoldMeterComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { narrowViewport } from '../../shared/viewport/narrow-viewport';
import {
  cardOf,
  dayOf,
  type EventWeek,
  leadingSession,
  placeOf,
  seatsOf,
} from '../data/event-list';
import { companyName, STATUS_LABELS, STATUS_VARIANTS } from '../data/labels';
import { isFull, isOver } from '../data/session-sale';
import { hoursOfSession, shortDate } from '../data/week';
import { WeekSessionCard } from '../week-session-card/week-session-card';

interface Badge {
  readonly label: string;
  readonly variant: FoldBadgeVariant;
}

/**
 * **Les événements d'une semaine.** Une table ; au téléphone, les cartes de « La semaine ».
 * Les brouillons y gardent la table : elle porte les cases à cocher pour publier.
 */
@Component({
  selector: 'app-fe-event-week-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldIconComponent,
    FoldMeterComponent,
    WeekSessionCard,
    MediaWidthPipe,
  ],
  templateUrl: './event-week-list.html',
  styleUrl: './event-week-list.scss',
})
export class EventWeekList {
  private readonly narrow = narrowViewport();

  readonly week = input.required<EventWeek>();
  readonly companies = input.required<readonly FolieEventCompanyView[]>();
  /** En millisecondes. */
  readonly now = input.required<number>();
  readonly selectable = input(false, { transform: booleanAttribute });
  readonly selected = model.required<ReadonlySet<string | number>>();
  readonly opened = output<FolieEventEventRowView>();

  protected readonly today = computed(() => dayOf(new Date(this.now()).toISOString()));
  protected readonly cards = computed(() =>
    this.narrow() && !this.selectable() && this.week().monday !== null
      ? this.week().events.flatMap((event) => cardOf(event, this.now()) ?? [])
      : null,
  );
  /** Les largeurs sont dites : d'une semaine à l'autre, les colonnes s'alignent. */
  protected readonly columns = computed<readonly FoldTableColumn<FolieEventEventRowView>[]>(() => [
    { key: 'title', label: 'Événement' },
    { key: 'when', label: 'Quand', width: '14rem' },
    { key: 'place', label: 'Où', width: '14rem', value: placeOf },
    ...(this.companies().length > 1
      ? [
          {
            key: 'company',
            label: 'Société',
            width: '10rem',
            value: (row: FolieEventEventRowView) =>
              companyName(this.companies(), row.legalEntityId),
          },
        ]
      : []),
    { key: 'filling', label: 'Remplissage', width: '12rem' },
    { key: 'status', label: 'État', width: '14rem' },
  ]);

  protected readonly rowKey = (row: FolieEventEventRowView): string => row.id;
  protected readonly rowName = (row: FolieEventEventRowView): string => row.title.fr;

  protected dateOf(row: FolieEventEventRowView): string {
    const session = leadingSession(row, this.now());
    return session === null ? 'Sans séance' : shortDate(dayOf(session.startsAt));
  }

  /** L'heure, et combien d'autres séances ; vide sans séance. */
  protected hoursOf(row: FolieEventEventRowView): string {
    const session = leadingSession(row, this.now());
    if (session === null) {
      return '';
    }
    const others = row.sessions.length - 1;
    const more =
      others === 0
        ? ''
        : ` · ${others} autre${others > 1 ? 's' : ''} séance${others > 1 ? 's' : ''}`;
    return `${hoursOfSession(session)}${more}`;
  }

  protected fillingOf(row: FolieEventEventRowView) {
    const { taken, capacity } = seatsOf(row);
    return {
      taken,
      capacity,
      label: `${taken} / ${capacity} places`,
      full: isFull({ taken, capacity, soldOut: row.soldOut }),
      /** Un brouillon et un événement annulé ne se remplissent pas. */
      shown: capacity > 0 && row.status !== 'draft' && row.status !== 'cancelled',
    };
  }

  protected badgesOf(row: FolieEventEventRowView): readonly Badge[] {
    const filling = this.fillingOf(row);
    const over = row.sessions.length > 0 && row.sessions.every((each) => isOver(each, this.now()));
    return [
      { label: STATUS_LABELS[row.status], variant: STATUS_VARIANTS[row.status] },
      ...(over ? [{ label: 'Terminé', variant: 'neutral' as const }] : []),
      ...(filling.shown && filling.full ? [{ label: 'Complet', variant: 'warning' as const }] : []),
      ...(row.featured ? [{ label: 'Mis en avant', variant: 'info' as const }] : []),
    ];
  }
}
