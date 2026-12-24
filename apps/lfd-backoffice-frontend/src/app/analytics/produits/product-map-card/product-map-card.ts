import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { ProductSalesRow } from '@lfd/backoffice-contracts';
import {
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInfoComponent,
} from 'fold-ng';

import { Chart, type ChartOption } from '../../../shared/chart/chart';
import { narrowViewport } from '../../../shared/viewport/narrow-viewport';
import { productMapOption } from '../product-insight-charts';
import { ProductLinks, type ProductLink } from '../product-links/product-links';
import {
  PRODUCT_SEGMENTS,
  productMapOf,
  SEGMENT_HINTS,
  SEGMENT_LABELS,
  type ProductSegment,
} from '../product-segments';

interface SegmentGroup {
  readonly segment: ProductSegment;
  readonly title: string;
  readonly hint: string;
  readonly products: readonly ProductLink[];
}

/** **La carte des produits** : ce qui plaît à beaucoup, à peu, et ce qu'on ne reprend pas. */
@Component({
  selector: 'app-product-map-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Chart,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInfoComponent,
    ProductLinks,
  ],
  templateUrl: './product-map-card.html',
  styleUrl: './product-map-card.scss',
})
export class ProductMapCard {
  readonly products = input.required<readonly ProductSalesRow[]>();
  readonly colors = input.required<ReadonlyMap<string, string>>();
  readonly picked = output<string>();

  private readonly narrow = narrowViewport();
  protected readonly map = computed(() => productMapOf(this.products()));
  protected readonly chart = computed<ChartOption>(() => {
    const map = this.map();
    return map === null ? {} : productMapOption(map, this.colors(), this.narrow());
  });
  protected readonly dependent = computed(() =>
    (this.map()?.points ?? []).some((point) => point.dependent),
  );
  protected readonly groups = computed<readonly SegmentGroup[]>(() => {
    const points = this.map()?.points ?? [];
    return PRODUCT_SEGMENTS.map((segment) => ({
      segment,
      title: SEGMENT_LABELS[segment],
      hint: SEGMENT_HINTS[segment],
      products: points.filter((point) => point.segment === segment).map((point) => point.row),
    })).filter((group) => group.products.length > 0);
  });
}
