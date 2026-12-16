import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { FolieShopKitRecipeStatus, FolieShopKitRecipeView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { componentsLabel, KIT_MODE_LABELS, kitName } from '../data/kit-words';
import { KitsService } from '../data/kits.service';

type Row = FolieShopKitRecipeView;

const TABS: readonly FoldTabItem<FolieShopKitRecipeStatus>[] = [
  { key: 'active', label: 'En service' },
  { key: 'archived', label: 'Archivées' },
];

/**
 * **Les recettes des kits** (`documentation/folie-shop/plan-stock.md`, § 7.5) :
 * ce que chaque kit contient, et la façon de le tenir. **1 appel** à
 * l'ouverture, 1 de plus par onglet.
 */
@Component({
  selector: 'app-kit-recipes-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    RouterLink,
    StockTabs,
  ],
  templateUrl: './kit-recipes-page.html',
  styleUrl: './kit-recipes-page.scss',
})
export class KitRecipesPage {
  private readonly api = inject(KitsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);

  protected readonly tabs = TABS;
  protected readonly columns: readonly FoldTableColumn<Row>[] = [
    { key: 'name', label: 'Kit', value: kitName },
    { key: 'sku', label: 'Référence', value: (row) => row.kitSku },
    { key: 'mode', label: 'Façon', value: (row) => KIT_MODE_LABELS[row.mode] },
    {
      key: 'components',
      label: 'Contenu d’un kit',
      value: (row) => componentsLabel(row.components),
    },
  ];
  protected readonly rowKey = (row: Row): string => row.id;

  readonly tab = signal<FolieShopKitRecipeStatus>('active');
  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly recipes = signal<readonly Row[]>([]);
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  /** Le numéro de la dernière lecture : une réponse en retard ne remplace pas la bonne. */
  private reading = 0;

  constructor() {
    effect(() => {
      const tab = this.tab();
      untracked(() => void this.load(tab));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.tab());
  }

  open(id: string): void {
    void this.router.navigate(['/folie-shop/stock/kits', id]);
  }

  private async load(tab: FolieShopKitRecipeStatus): Promise<void> {
    this.reading += 1;
    const reading = this.reading;
    this.state.set('loading');
    try {
      const recipes = await this.api.recipes(tab);
      if (reading === this.reading) {
        this.recipes.set(recipes);
        this.state.set('ready');
      }
    } catch {
      if (reading === this.reading) {
        this.state.set('error');
      }
    }
  }
}
