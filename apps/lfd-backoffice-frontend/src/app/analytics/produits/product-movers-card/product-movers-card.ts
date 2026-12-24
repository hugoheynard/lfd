import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { ProductSalesRow } from '@lfd/backoffice-contracts';
import { FoldCardComponent, FoldElementTitleComponent, FoldEmptyStateComponent } from 'fold-ng';

import { Chart } from '../../../shared/chart/chart';
import { narrowViewport } from '../../../shared/viewport/narrow-viewport';
import { moversHeight, moversOption } from '../product-insight-charts';
import { ProductLinks } from '../product-links/product-links';
import { moverOf, topMoversOf, type Mover } from '../product-movers';

interface MoverGroup {
  readonly story: 'first' | 'stopped';
  readonly title: string;
  readonly hint: string;
  readonly products: readonly Mover[];
}

/**
 * **Qu'est-ce qui a changé depuis la période d'avant ?** Les plus gros écarts en
 * euros, puis les produits qui débutent et ceux qui se sont arrêtés.
 */
@Component({
  selector: 'app-product-movers-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Chart,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    ProductLinks,
  ],
  templateUrl: './product-movers-card.html',
  styleUrl: './product-movers-card.scss',
})
export class ProductMoversCard {
  readonly products = input.required<readonly ProductSalesRow[]>();
  readonly picked = output<string>();

  private readonly narrow = narrowViewport();
  protected readonly movers = computed(() => topMoversOf(this.products()));
  protected readonly chart = computed(() => moversOption(this.movers(), this.narrow()));
  protected readonly height = computed(() => moversHeight(this.movers()));

  protected readonly groups = computed<readonly MoverGroup[]>(() => {
    const all = this.products().map(moverOf);
    const groups: readonly MoverGroup[] = [
      {
        story: 'first',
        title: 'Premières ventes',
        hint: 'Jamais vendus avant cette période.',
        products: all.filter((mover) => mover.story === 'first'),
      },
      {
        story: 'stopped',
        title: 'Plus vendus',
        hint: 'Vendus sur la période précédente, pas sur celle-ci.',
        products: all.filter((mover) => mover.story === 'stopped'),
      },
    ];
    return groups.filter((group) => group.products.length > 0);
  });
}
