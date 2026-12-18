import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type {
  FolieEventCompanyView,
  FolieEventEventStatus,
  FolieEventEventSummaryView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
  FoldTabPanelComponent,
  FoldTabsComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import {
  choiceLabel,
  companyName,
  companyOptions,
  startLabel,
  STATUS_LABELS,
  STATUS_VARIANTS,
} from '../data/labels';
import { ProgrammeService } from '../data/programme.service';
import { TicketedEventsService } from '../data/ticketed-events.service';
import {
  EventCreatePanel,
  type EventCreatePanelData,
} from '../event-create-panel/event-create-panel';

type LoadState = 'loading' | 'error' | 'ready';
type Tab = 'all' | FolieEventEventStatus;

const TABS: readonly { readonly key: Tab; readonly label: string }[] = [
  { key: 'all', label: 'Tous' },
  { key: 'draft', label: 'Brouillons' },
  { key: 'published', label: 'Publiés' },
  { key: 'paused', label: 'Suspendus' },
  { key: 'cancelled', label: 'Annulés' },
  { key: 'archived', label: 'Archivés' },
];

/**
 * **Les événements** des sociétés que la personne gère. L'onglet « Brouillons »
 * permet d'en publier plusieurs d'un coup, tout ou rien : le refus du serveur
 * nomme chaque date qui bloque, et reste affiché.
 */
@Component({
  selector: 'app-fe-ticketed-events-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  templateUrl: './ticketed-events-page.html',
  styleUrl: './ticketed-events-page.scss',
})
export class TicketedEventsPage {
  private readonly api = inject(TicketedEventsService);
  private readonly programme = inject(ProgrammeService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  protected readonly publishing = new Gesture();

  protected readonly tabs = TABS;
  protected readonly badgeOf = ({ status }: FolieEventEventSummaryView) => ({
    label: STATUS_LABELS[status],
    variant: STATUS_VARIANTS[status],
  });
  protected readonly rowKey = (row: FolieEventEventSummaryView): string => row.id;

  protected readonly state = signal<LoadState>('loading');
  readonly tab = signal<Tab>('all');
  protected readonly company = signal<string | null>(null);
  protected readonly events = signal<readonly FolieEventEventSummaryView[]>([]);
  protected readonly companies = signal<readonly FolieEventCompanyView[]>([]);
  readonly selected = signal<ReadonlySet<string | number>>(new Set());

  protected readonly canWrite = computed(() => this.permissions.can('folie_event_programme:write'));
  protected readonly canCreate = computed(
    () => this.canWrite() && companyOptions(this.companies()).length > 0,
  );
  protected readonly selectable = computed(() => this.canWrite() && this.tab() === 'draft');
  protected readonly companyFilter = computed(() =>
    this.companies().map(({ id, name }) => ({ value: id, label: name })),
  );

  protected readonly columns = computed<readonly FoldTableColumn<FolieEventEventSummaryView>[]>(
    () => [
      { key: 'title', label: 'Événement', value: (row) => row.title.fr },
      { key: 'startsAt', label: 'Début', value: (row) => startLabel(row.startsAt) },
      { key: 'status', label: 'État' },
      { key: 'venue', label: 'Lieu', value: (row) => choiceLabel(row.venue) },
      { key: 'theme', label: 'Thème', value: (row) => choiceLabel(row.theme) },
      { key: 'capacity', label: 'Places', numeric: true, value: (row) => row.capacity },
      {
        key: 'company',
        label: 'Société',
        value: (row) => companyName(this.companies(), row.legalEntityId),
      },
      { key: 'number', label: 'Numéro', value: (row) => row.number },
    ],
  );

  constructor() {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    this.selected.set(new Set());
    const tab = this.tab();
    try {
      const [companies, events] = await Promise.all([
        this.programme.companies(),
        this.api.list({
          status: tab === 'all' ? undefined : tab,
          legalEntityId: this.company() ?? undefined,
        }),
      ]);
      this.companies.set(companies);
      this.events.set(events);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async showTab(tab: Tab): Promise<void> {
    this.tab.set(tab);
    await this.reload();
  }

  async showCompany(company: string | null): Promise<void> {
    this.company.set(company);
    await this.reload();
  }

  protected open({ id }: FolieEventEventSummaryView): void {
    void this.router.navigate(['/folie-event/evenements', id]);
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
