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
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldElementTitleComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  FoldTabPanelComponent,
  type FoldTabItem,
  FoldTabsComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { expectedDayLabel } from '../../../stock/data/incoming-stock';
import { PageGestures } from '../../data/gestures';
import { Reading } from '../data/reading';
import { SeasonsService } from '../data/seasons.service';
import { ReadingSection } from '../reading-section/reading-section';
import { SalesPlanCard } from '../sales-plan-card/sales-plan-card';
import { SeasonPanel, type SeasonPanelData } from '../season-panel/season-panel';
import { SeasonProductsCard } from '../season-products-card/season-products-card';
import { SellThroughCard } from '../sell-through-card/sell-through-card';

type SeasonTab = 'products' | 'plan' | 'sell-through';

const TABS: readonly FoldTabItem<SeasonTab>[] = [
  { key: 'products', label: 'Produits' },
  { key: 'plan', label: 'Plan de ventes' },
  { key: 'sell-through', label: 'Écoulement' },
];

/**
 * **Une saison** (`documentation/folie-shop/plan-stock.md`, § 10.3 bis) : ses
 * dates, ses produits, son plan de ventes et ce qui s'écoule. Archivée, elle se
 * lit encore et ne change plus.
 *
 * À l'ouverture : **1 appel** ; le plan et l'écoulement se calculent à
 * l'ouverture de leur onglet.
 */
@Component({
  selector: 'app-season-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDangerZoneComponent,
    FoldElementTitleComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    ReadingSection,
    RouterLink,
    SalesPlanCard,
    SeasonProductsCard,
    SellThroughCard,
  ],
  templateUrl: './season-page.html',
  styleUrl: './season-page.scss',
})
export class SeasonPage {
  private readonly api = inject(SeasonsService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gestures = new PageGestures();

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly tabs = TABS;
  readonly tab = signal<SeasonTab>('products');
  protected readonly reading = new Reading(() => this.api.one(this.id()));
  protected readonly season = this.reading.value;
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_purchasing:write'));
  protected readonly canSeeBudget = computed(() =>
    this.permissions.can('folie_shop_stock_value:read'),
  );
  protected readonly editable = computed(
    () => this.canWrite() && this.season()?.status === 'active',
  );
  protected readonly dayLabel = expectedDayLabel;

  constructor() {
    effect(() => {
      this.id();
      untracked(() => void this.reading.restart());
    });
  }

  async correct(): Promise<void> {
    const season = this.season();
    if (season === null) {
      return;
    }
    const id = await this.panels.open<SeasonPanelData, string>(SeasonPanel, { data: { season } })
      .closed;
    if (id !== undefined) {
      await this.reading.refresh();
    }
  }

  protected async reread(): Promise<void> {
    await this.reading.refresh();
  }

  async archive(): Promise<void> {
    await this.play('Saison archivée.', 'La saison n’a pas pu être archivée.', () =>
      this.api.archive(this.id()),
    );
  }

  async restore(): Promise<void> {
    await this.play('Saison rouverte.', 'La saison n’a pas pu être rouverte.', () =>
      this.api.restore(this.id()),
    );
  }

  private async play(
    success: string,
    fallback: string,
    gesture: () => Promise<void>,
  ): Promise<void> {
    if (await this.gestures.run(success, fallback, gesture)) {
      await this.reading.refresh();
    }
  }
}
