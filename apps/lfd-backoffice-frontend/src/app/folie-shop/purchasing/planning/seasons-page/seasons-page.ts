import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type { FolieShopListedStatus, FolieShopSeasonSummaryView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { statusTabs } from '../../../data/reference-status';
import { expectedDayLabel } from '../../../stock/data/incoming-stock';
import { PurchasingTabs } from '../../purchasing-tabs/purchasing-tabs';
import { Reading } from '../data/reading';
import { SeasonsService } from '../data/seasons.service';
import { ReadingSection } from '../reading-section/reading-section';
import { SeasonPanel, type SeasonPanelData } from '../season-panel/season-panel';

type Row = FolieShopSeasonSummaryView;

function period(from: string, to: string): string {
  return `${expectedDayLabel(from)} → ${expectedDayLabel(to)}`;
}

const COLUMNS: readonly FoldTableColumn<Row>[] = [
  { key: 'code', label: 'Saison', value: (row) => row.code },
  { key: 'buying', label: 'Achats', value: (row) => period(row.buyingFrom, row.buyingTo) },
  { key: 'sales', label: 'Ventes', value: (row) => period(row.salesFrom, row.salesTo) },
  { key: 'products', label: 'Produits', numeric: true, value: (row) => row.productCount },
];

/**
 * **Les saisons** de la Folie Shop (`documentation/folie-shop/plan-stock.md`,
 * § 10.3 bis), en service ou archivées. **1 appel** à l'ouverture, un de plus
 * par changement d'onglet.
 */
@Component({
  selector: 'app-seasons-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    PurchasingTabs,
    ReadingSection,
  ],
  templateUrl: './seasons-page.html',
  styleUrl: './seasons-page.scss',
})
export class SeasonsPage {
  private readonly api = inject(SeasonsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly tabs = statusTabs('Archivées');
  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: Row): string => row.id;

  readonly tab = signal<FolieShopListedStatus>('active');
  protected readonly reading = new Reading(() => this.api.list(this.tab()));
  protected readonly rows = computed(() => this.reading.value() ?? []);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));

  constructor() {
    effect(() => {
      this.tab();
      untracked(() => void this.reading.restart());
    });
  }

  protected async declare(): Promise<void> {
    const id = await this.panels.open<SeasonPanelData, string>(SeasonPanel, {
      data: { season: null },
    }).closed;
    if (id !== undefined) {
      this.open(id);
    }
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/achats/saisons', id]);
  }
}
