import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type {
  FolieEventCompanyView,
  FolieEventRecordStatus,
  FolieEventVenueView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldTableColumn,
  FoldTabPanelComponent,
  FoldTabsComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { companyName, companyOptions } from '../data/labels';
import { ProgrammeService } from '../data/programme.service';
import { RECORD_TABS } from '../data/record-tabs';
import { VenuePanel, type VenuePanelData } from '../venue-panel/venue-panel';

type LoadState = 'loading' | 'error' | 'ready';

/** **Les lieux** des sociétés que la personne gère. Un clic ouvre la fiche dans un panneau. */
@Component({
  selector: 'app-fe-venues-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  templateUrl: './venues-page.html',
  styleUrl: './venues-page.scss',
})
export class VenuesPage {
  private readonly api = inject(ProgrammeService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly tabs = RECORD_TABS;
  protected readonly rowKey = (row: FolieEventVenueView): string => row.id;

  protected readonly state = signal<LoadState>('loading');
  protected readonly tab = signal<FolieEventRecordStatus>('active');
  protected readonly rows = signal<readonly FolieEventVenueView[]>([]);
  protected readonly companies = signal<readonly FolieEventCompanyView[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_event_programme:write'));
  protected readonly canCreate = computed(
    () => this.canWrite() && companyOptions(this.companies()).length > 0,
  );

  protected readonly columns = computed<readonly FoldTableColumn<FolieEventVenueView>[]>(() => [
    { key: 'name', label: 'Nom', value: (row) => row.name },
    { key: 'city', label: 'Ville', value: (row) => row.address.city },
    {
      key: 'maxAttendance',
      label: 'Personnes au plus',
      numeric: true,
      value: (row) => row.maxAttendance,
    },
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
      const [companies, rows] = await Promise.all([
        this.api.companies(),
        this.api.venues(this.tab()),
      ]);
      this.companies.set(companies);
      this.rows.set(rows);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async showTab(tab: FolieEventRecordStatus): Promise<void> {
    this.tab.set(tab);
    await this.reload();
  }

  /** `null` : une fiche neuve. */
  async open(held: FolieEventVenueView | null): Promise<void> {
    const { closed } = this.panels.open<VenuePanelData, true>(VenuePanel, {
      data: {
        held,
        companies: this.companies(),
        canWrite: this.canWrite(),
        ...(this.permissions.can('seating_plans:read') ? { canReadRooms: true } : {}),
      },
    });
    if ((await closed) === true) {
      await this.reload();
    }
  }
}
