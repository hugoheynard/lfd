import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type {
  FolieEventCompanyView,
  FolieEventRecordStatus,
  FolieEventThemeView,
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
import { ThemePanel, type ThemePanelData } from '../theme-panel/theme-panel';

type LoadState = 'loading' | 'error' | 'ready';

/** **Les thèmes** des sociétés que la personne gère. Un clic ouvre la fiche dans un panneau. */
@Component({
  selector: 'app-fe-themes-page',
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
  templateUrl: './themes-page.html',
  styleUrl: './themes-page.scss',
})
export class ThemesPage {
  private readonly api = inject(ProgrammeService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly tabs = RECORD_TABS;
  protected readonly rowKey = (row: FolieEventThemeView): string => row.id;

  protected readonly state = signal<LoadState>('loading');
  protected readonly tab = signal<FolieEventRecordStatus>('active');
  protected readonly rows = signal<readonly FolieEventThemeView[]>([]);
  protected readonly companies = signal<readonly FolieEventCompanyView[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_event_programme:write'));
  protected readonly canCreate = computed(
    () => this.canWrite() && companyOptions(this.companies()).length > 0,
  );

  protected readonly columns = computed<readonly FoldTableColumn<FolieEventThemeView>[]>(() => [
    { key: 'name', label: 'Nom', value: (row) => row.name },
    {
      key: 'poster',
      label: 'Affiche',
      value: (row) => (row.posterUrl === null ? 'Sans affiche' : 'Oui'),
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
        this.api.themes(this.tab()),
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
  async open(held: FolieEventThemeView | null): Promise<void> {
    const { closed } = this.panels.open<ThemePanelData, true>(ThemePanel, {
      data: { held, companies: this.companies(), canWrite: this.canWrite() },
    });
    if ((await closed) === true) {
      await this.reload();
    }
  }
}
