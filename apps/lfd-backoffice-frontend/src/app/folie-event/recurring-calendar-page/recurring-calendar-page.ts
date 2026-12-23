import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieEventCalendarDayView,
  FolieEventRecurringCalendarView,
  FolieEventRecurringEventView,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldDateComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  FoldPopoverComponent,
  FoldPopoverTriggerDirective,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { dayNotes, dayState, daysToPrepare } from '../data/calendar-day';
import { Gesture } from '../data/gesture';
import { cadenceLabel, choiceLabel, dayLabel } from '../data/labels';
import { RecurringEventsService } from '../data/recurring-events.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventSpacesCard } from '../event-spaces-card/event-spaces-card';
import {
  CalendarDayPanel,
  type CalendarDayPanelData,
} from '../calendar-day-panel/calendar-day-panel';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Le calendrier d'un rendez-vous** : tous ses jours, créés ou non. On les
 * prépare d'un geste, on en publie plusieurs ensemble, et un clic ouvre un jour
 * pour le sauter, le reprendre ou changer son thème.
 */
@Component({
  selector: 'app-fe-recurring-calendar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EventSpacesCard,
    FoldBackLinkComponent,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldDateComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPopoverComponent,
    FoldPopoverTriggerDirective,
    RouterLink,
  ],
  templateUrl: './recurring-calendar-page.html',
  styleUrl: './recurring-calendar-page.scss',
})
export class RecurringCalendarPage {
  private readonly api = inject(RecurringEventsService);
  private readonly events = inject(TicketedEventsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gesture = new Gesture();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly recurring = signal<FolieEventRecurringEventView | null>(null);
  readonly calendar = signal<FolieEventRecurringCalendarView>({ version: 0, days: [] });
  readonly selected = signal<ReadonlySet<string | number>>(new Set());
  protected readonly addOpen = signal(false);
  readonly newDay = signal('');

  protected readonly spaceHolder = computed(() => ({
    type: 'recurring-events' as const,
    id: this.id(),
  }));
  protected readonly canWrite = computed(() => this.permissions.can('folie_event_programme:write'));
  protected readonly toPrepare = computed(() => daysToPrepare(this.calendar().days).length);
  protected readonly description = computed(() => {
    const recurring = this.recurring();
    return recurring === null
      ? ''
      : `${cadenceLabel(recurring.startsOn, recurring.everyWeeks)} à ${recurring.startTime}, ` +
          `du ${dayLabel(recurring.startsOn)} au ${dayLabel(recurring.endsOn)} · ${choiceLabel(recurring.venue)}`;
  });
  /** Seuls les brouillons cochés partent ; le reste de la sélection ne compte pas. */
  readonly publishable = computed(() =>
    this.calendar().days.flatMap(({ day, date }) =>
      date !== null && date.status === 'draft' && this.selected().has(day)
        ? [{ id: date.id, version: date.version }]
        : [],
    ),
  );

  protected readonly rowKey = (row: FolieEventCalendarDayView): string => row.day;
  protected readonly stateOf = dayState;
  protected readonly notesOf = (row: FolieEventCalendarDayView): string => dayNotes(row).join(', ');
  protected readonly columns: readonly FoldTableColumn<FolieEventCalendarDayView>[] = [
    { key: 'day', label: 'Jour', value: (row) => dayLabel(row.day) },
    { key: 'state', label: 'État' },
    { key: 'theme', label: 'Thème', value: (row) => choiceLabel(row.theme) },
    { key: 'notes', label: 'À noter', value: (row) => this.notesOf(row) },
    { key: 'number', label: 'Numéro', value: (row) => row.date?.number ?? '—' },
  ];

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.id()): Promise<void> {
    this.state.set('loading');
    try {
      const [recurring, calendar] = await Promise.all([this.api.one(id), this.api.calendar(id)]);
      this.recurring.set(recurring);
      this.calendar.set(calendar);
      this.selected.set(new Set());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  prepare(): Promise<void> {
    return this.play('Dates préparées, en brouillon.', 'Aucune date n’a été créée.', () =>
      this.api.prepare(this.id(), this.calendar().version),
    );
  }

  async addDay(): Promise<void> {
    const day = this.newDay();
    if (day === '') {
      return;
    }
    this.addOpen.set(false);
    await this.play('Jour ajouté. Il reste à le préparer.', 'Le jour n’a pas été ajouté.', () =>
      this.api.addDay(this.id(), day, this.calendar().version),
    );
    this.newDay.set('');
  }

  async publishSelected(): Promise<void> {
    const events = this.publishable();
    if (events.length > 0) {
      await this.play('Dates publiées.', 'Rien n’a été publié.', () =>
        this.events.publishAll({ events }),
      );
    }
  }

  async open(day: FolieEventCalendarDayView): Promise<void> {
    const recurring = this.recurring();
    if (recurring === null) {
      return;
    }
    const { closed } = this.panels.open<CalendarDayPanelData, true>(CalendarDayPanel, {
      data: { recurring, day, version: this.calendar().version, canWrite: this.canWrite() },
    });
    if ((await closed) === true) {
      await this.refresh();
    }
  }

  private async play(success: string, fallback: string, send: () => Promise<void>): Promise<void> {
    if (await this.gesture.run(fallback, send)) {
      this.notify.success(success);
    }
    await this.refresh();
  }

  /** Relu même après un refus : c'est souvent que quelqu'un d'autre a bougé le calendrier. */
  private async refresh(): Promise<void> {
    try {
      this.calendar.set(await this.api.calendar(this.id()));
      this.selected.set(new Set());
    } catch (error) {
      this.notify.error(error, 'Le calendrier n’a pas pu être relu : rechargez la page.');
    }
  }
}
