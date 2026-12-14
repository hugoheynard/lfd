import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { FolieShopListedStatus, FolieShopSizeChartView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPopoverComponent,
  FoldPopoverTriggerDirective,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { GestureIntents } from '../../shared/gesture-intents';
import { inputOf } from '../data/localized-draft';
import { statusTabs } from '../data/reference-status';
import { SizeChartsService } from '../data/size-charts.service';

type LoadState = 'loading' | 'error' | 'ready';

const COLUMNS: readonly FoldTableColumn<FolieShopSizeChartView>[] = [
  { key: 'name', label: 'Nom', value: (row) => row.name.fr },
  {
    key: 'sizes',
    label: 'Tailles',
    value: (row) => row.sizes.map((size) => size.code).join(' · '),
  },
  {
    key: 'guide',
    label: 'Guide des mesures',
    numeric: true,
    value: (row) => row.sizes.filter((size) => size.measurements.length > 0).length,
  },
];

/** Le sujet de l'intention de déclarer : un seul popover, un seul geste à la fois. */
const DECLARE_SUBJECT = 'declare-size-chart';

/** « XS, S, M » → `["XS", "S", "M"]` : virgules ou espaces, vides écartés. */
export function parseSizeCodes(text: string): string[] {
  return text
    .split(/[,;\s]+/u)
    .map((code) => code.trim())
    .filter((code) => code !== '');
}

/**
 * **Les grilles de tailles** de la Folie Shop (`plan-catalogue.md`, § 5.1) :
 * en service ou archivées, et « Nouvelle grille » (un nom, ses tailles dans
 * l'ordre) qui mène à la grille une fois déclarée.
 *
 * À l'ouverture : **1 appel** (la liste de l'onglet). Changer d'onglet en
 * refait un.
 */
@Component({
  selector: 'app-size-charts-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPopoverComponent,
    FoldPopoverTriggerDirective,
    FoldTabPanelComponent,
    FoldTabsComponent,
  ],
  templateUrl: './size-charts-page.html',
  styleUrl: './size-charts-page.scss',
})
export class SizeChartsPage {
  private readonly api = inject(SizeChartsService);
  private readonly notify = inject(NotifyService);
  private readonly router = inject(Router);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  protected readonly columns = COLUMNS;
  protected readonly tabs = statusTabs('Archivées');
  protected readonly rowKey = (row: FolieShopSizeChartView): string => row.id;

  readonly tab = signal<FolieShopListedStatus>('active');
  protected readonly state = signal<LoadState>('loading');
  protected readonly charts = signal<readonly FolieShopSizeChartView[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_catalogue:write'));

  protected readonly declareOpen = signal(false);
  /** Le popover — publics pour que la spec joue le geste sans le DOM projeté. */
  readonly draftName = signal('');
  readonly draftCodes = signal('');
  protected readonly declaring = signal(false);
  protected readonly canDeclare = computed(
    () => this.draftName().trim() !== '' && !this.declaring(),
  );

  constructor() {
    void this.reload();
  }

  async reload(): Promise<void> {
    this.state.set('loading');
    try {
      this.charts.set(await this.api.list(this.tab()));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async showTab(tab: FolieShopListedStatus): Promise<void> {
    this.tab.set(tab);
    await this.reload();
  }

  protected open(row: FolieShopSizeChartView): void {
    void this.router.navigate(['/folie-shop/tailles', row.id]);
  }

  async declare(): Promise<void> {
    if (!this.canDeclare()) {
      return;
    }
    this.declaring.set(true);
    try {
      const created = await this.api.declare(
        {
          name: inputOf({ fr: this.draftName(), en: '', it: '' }),
          sizes: parseSizeCodes(this.draftCodes()).map((code) => ({ code })),
        },
        this.intents.keyFor(DECLARE_SUBJECT),
      );
      this.intents.done(DECLARE_SUBJECT);
      this.declareOpen.set(false);
      this.draftName.set('');
      this.draftCodes.set('');
      await this.router.navigate(['/folie-shop/tailles', created.id]);
    } catch (error) {
      this.notify.refused(error, 'La grille n’a pas pu être déclarée.');
    } finally {
      this.declaring.set(false);
    }
  }
}
