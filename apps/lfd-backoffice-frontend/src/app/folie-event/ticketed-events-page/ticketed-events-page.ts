import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type {
  FolieEventCompanyView,
  FolieEventEventRowView,
  FolieEventRecurringEventSummaryView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  FoldSearchComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { feedTailState } from '../../mediatheque/rules/feed-tail-state';
import { FeedTail } from '../../mediatheque/ui/feed-tail/feed-tail';
import { NotifyService } from '../../notify.service';
import { EVENT_TABS, type EventWeek, tabOf, weeksOf } from '../data/event-list';
import { Gesture } from '../data/gesture';
import { companyOptions } from '../data/labels';
import { MinuteClock } from '../data/minute-clock';
import { ProgrammeService } from '../data/programme.service';
import { RecurringEventsService } from '../data/recurring-events.service';
import { type EventListCriteria, TicketedEventsService } from '../data/ticketed-events.service';
import {
  EventCreatePanel,
  type EventCreatePanelData,
} from '../event-create-panel/event-create-panel';
import { EventWeekList } from '../event-week-list/event-week-list';

type LoadState = 'loading' | 'error' | 'ready';

/** On cherche quand la frappe s'arrête. */
const SEARCH_PAUSE_MS = 250;

/**
 * **Les événements** des sociétés que la personne gère, par semaine, une page à la fois :
 * la suite arrive en défilant, et le serveur cherche et filtre — dans tous, pas seulement
 * dans ceux déjà lus. L'adresse dit ce qu'on regarde. L'onglet « Brouillons »
 * permet d'en publier plusieurs d'un coup, tout ou rien : le refus du serveur
 * nomme chaque date qui bloque, et reste affiché.
 */
@Component({
  selector: 'app-fe-ticketed-events-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    EventWeekList,
    FeedTail,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldSearchComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  providers: [MinuteClock],
  templateUrl: './ticketed-events-page.html',
  styleUrl: './ticketed-events-page.scss',
})
export class TicketedEventsPage {
  private readonly api = inject(TicketedEventsService);
  private readonly programme = inject(ProgrammeService);
  private readonly recurringEvents = inject(RecurringEventsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  protected readonly publishing = new Gesture();

  protected readonly tabs = EVENT_TABS;
  protected readonly now = inject(MinuteClock).now;

  /** `?onglet=`, `?cherche=`, `?recurrent=` et `?societe=` : revenir d'une fiche les retrouve. */
  readonly onglet = input<string>();
  readonly cherche = input<string>();
  readonly recurrent = input<string>();
  readonly societe = input<string>();

  protected readonly tab = computed(() => tabOf(this.onglet()));
  private readonly criteria = computed<EventListCriteria>(
    () => ({
      view: this.tab(),
      text: this.cherche(),
      recurringEventId: this.recurrent(),
      legalEntityId: this.societe(),
    }),
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  protected readonly filtered = computed(
    () => (this.cherche() ?? this.recurrent() ?? this.societe()) !== undefined,
  );

  protected readonly state = signal<LoadState>('loading');
  protected readonly events = signal<readonly FolieEventEventRowView[]>([]);
  private readonly next = signal<string | null>(null);
  private readonly pages = signal(0);
  protected readonly following = signal(false);
  protected readonly followFailed = signal(false);
  protected readonly companies = signal<readonly FolieEventCompanyView[]>([]);
  private readonly recurring = signal<readonly FolieEventRecurringEventSummaryView[]>([]);
  readonly selected = signal<ReadonlySet<string | number>>(new Set());
  /** Chaque lecture neuve périme les précédentes : une réponse en retard ne s'affiche pas. */
  private reading = 0;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  /** Les brouillons restent ensemble : une seule case les coche tous. */
  protected readonly weeks = computed<readonly EventWeek[]>(() =>
    this.selectable()
      ? [{ monday: null, title: 'À publier', dates: null, events: this.events() }]
      : weeksOf(this.events(), this.now()),
  );
  protected readonly tail = computed(() =>
    feedTailState({
      failed: this.followFailed(),
      loading: this.following(),
      hasMore: this.next() !== null,
      ended: this.pages() > 1,
    }),
  );
  protected readonly canWrite = computed(() => this.permissions.can('folie_event_programme:write'));
  protected readonly canCreate = computed(
    () => this.canWrite() && companyOptions(this.companies()).length > 0,
  );
  protected readonly selectable = computed(() => this.canWrite() && this.tab() === 'draft');
  protected readonly companyFilter = computed(() =>
    this.companies().map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly recurringFilter = computed(() =>
    this.recurring().map(({ id, title }) => ({ value: id, label: title.fr })),
  );

  constructor() {
    effect(() => {
      this.criteria();
      untracked(() => void this.reload());
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  /** La première page. */
  async reload(): Promise<void> {
    const reading = ++this.reading;
    this.state.set('loading');
    this.selected.set(new Set());
    this.following.set(false);
    this.followFailed.set(false);
    try {
      const [page, companies, recurring] = await Promise.all([
        this.api.search(this.criteria()),
        this.programme.companies(),
        this.recurringEvents.list(),
      ]);
      if (reading !== this.reading) {
        return;
      }
      this.companies.set(companies);
      this.recurring.set(recurring);
      this.events.set(page.items);
      this.next.set(page.nextCursor);
      this.pages.set(1);
      this.state.set('ready');
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }

  /** La page suivante, sous celles déjà lues. */
  async follow(): Promise<void> {
    const after = this.next();
    if (after === null || this.following()) {
      return;
    }
    const reading = this.reading;
    this.following.set(true);
    this.followFailed.set(false);
    try {
      const page = await this.api.search(this.criteria(), after);
      if (reading === this.reading) {
        // Une séance finie entre deux pages déplace son événement : il ne se montre pas deux fois.
        const known = new Set(this.events().map(({ id }) => id));
        this.events.update((held) => [...held, ...page.items.filter(({ id }) => !known.has(id))]);
        this.next.set(page.nextCursor);
        this.pages.update((count) => count + 1);
      }
    } catch {
      this.followFailed.set(reading === this.reading);
    } finally {
      if (reading === this.reading) {
        this.following.set(false);
      }
    }
  }

  protected typed(text: string): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(
      () => void this.look({ cherche: text.trim() === '' ? null : text.trim() }),
      SEARCH_PAUSE_MS,
    );
  }

  /** `null` retire le critère de l'adresse. */
  async look(criteria: {
    readonly onglet?: string | null;
    readonly cherche?: string | null;
    readonly recurrent?: string | null;
    readonly societe?: string | null;
  }): Promise<void> {
    await this.router.navigate(['/folie-event/evenements'], {
      queryParams: criteria,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected open({ id }: FolieEventEventRowView): void {
    void this.router.navigate(['/folie-event/evenements', id], {
      queryParamsHandling: 'preserve',
    });
  }

  async create(): Promise<void> {
    const { closed } = this.panels.open<EventCreatePanelData, string>(EventCreatePanel, {
      data: { companies: this.companies() },
    });
    const id = await closed;
    if (id !== undefined) {
      await this.router.navigate(['/folie-event/evenements', id]);
    }
  }

  async publishSelected(): Promise<void> {
    const events = this.events()
      .filter(({ id }) => this.selected().has(id))
      .map(({ id, version }) => ({ id, version }));
    if (events.length === 0) {
      return;
    }
    const done = await this.publishing.run('Rien n’a été publié : réessayez.', () =>
      this.api.publishAll({ events }),
    );
    if (done) {
      this.notify.success(
        events.length === 1 ? 'Événement publié.' : `${String(events.length)} événements publiés.`,
      );
      await this.reload();
    }
  }
}
