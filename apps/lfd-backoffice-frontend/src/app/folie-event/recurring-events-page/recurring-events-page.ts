import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type {
  FolieEventCompanyView,
  FolieEventRecurringEventSummaryView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { choiceLabel, companyName, companyOptions, dayLabel, slotsLabel } from '../data/labels';
import { ProgrammeService } from '../data/programme.service';
import { RecurringEventsService } from '../data/recurring-events.service';

type LoadState = 'loading' | 'error' | 'ready';

/** **Les rendez-vous** : ce qui revient chaque semaine, réglé une fois. */
@Component({
  selector: 'app-fe-recurring-events-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
  ],
  templateUrl: './recurring-events-page.html',
})
export class RecurringEventsPage {
  private readonly api = inject(RecurringEventsService);
  private readonly programme = inject(ProgrammeService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly rowKey = (row: FolieEventRecurringEventSummaryView): string => row.id;
  protected readonly state = signal<LoadState>('loading');
  protected readonly rows = signal<readonly FolieEventRecurringEventSummaryView[]>([]);
  protected readonly companies = signal<readonly FolieEventCompanyView[]>([]);
  protected readonly canCreate = computed(
    () =>
      this.permissions.can('folie_event_programme:write') &&
      companyOptions(this.companies()).length > 0,
  );

  protected readonly columns = computed<
    readonly FoldTableColumn<FolieEventRecurringEventSummaryView>[]
  >(() => [
    { key: 'title', label: 'Événement récurrent', value: (row) => row.title.fr },
    {
      key: 'cadence',
      label: 'Quand',
      value: (row) => slotsLabel(row.slots, row.everyWeeks),
    },
    {
      key: 'period',
      label: 'Période',
      value: ({ startsOn, endsOn, periods }) =>
        `${dayLabel(startsOn)} → ${dayLabel(endsOn)}` +
        (periods.length === 1 ? '' : `, en ${String(periods.length)} périodes`),
    },
    { key: 'venue', label: 'Lieu', value: (row) => choiceLabel(row.venue) },
    {
      key: 'company',
      label: 'Société',
      value: (row) => companyName(this.companies(), row.legalEntityId),
    },
  ]);

  constructor() {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    try {
      const [companies, rows] = await Promise.all([this.programme.companies(), this.api.list()]);
      this.companies.set(companies);
      this.rows.set(rows);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected open({ id }: FolieEventRecurringEventSummaryView): void {
    void this.router.navigate(['/folie-event/rendez-vous', id]);
  }
}
