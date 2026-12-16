import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieShopPlannedProductView,
  FolieShopSalesPlanLineView,
} from '@lfd/backoffice-contracts';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldDataTableRowDetailDirective,
  FoldDataTableRowNoteDirective,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { curveSourceLabel, knownName, planGapLabel, referenceLabel } from '../data/planning-words';
import { Reading } from '../data/reading';
import { SeasonsService } from '../data/seasons.service';
import { ReadingSection } from '../reading-section/reading-section';

type Product = FolieShopPlannedProductView;
type Line = FolieShopSalesPlanLineView;

/** Les pièces d'un produit, toutes tailles ; `—` tant qu'il ne se répartit pas. */
function total(product: Product, of: (line: Line) => number): string | number {
  return product.missing === null ? product.lines.reduce((sum, line) => sum + of(line), 0) : '—';
}

const COLUMNS: readonly FoldTableColumn<Product>[] = [
  { key: 'name', label: 'Produit', value: (row) => knownName(row.productName) },
  { key: 'target', label: 'Visées', numeric: true, value: (row) => row.targetPieces ?? '—' },
  { key: 'sold', label: 'Vendues', numeric: true, value: (row) => total(row, (one) => one.sold) },
  {
    key: 'available',
    label: 'En stock',
    numeric: true,
    value: (row) => total(row, (one) => one.available),
  },
  {
    key: 'incoming',
    label: 'En route',
    numeric: true,
    value: (row) => total(row, (one) => one.incoming),
  },
  { key: 'need', label: 'À acheter', numeric: true, value: (row) => total(row, (one) => one.need) },
];

const LINE_COLUMNS: readonly FoldTableColumn<Line>[] = [
  { key: 'size', label: 'Taille', value: (row) => row.sizeCode ?? 'Sans taille' },
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'planned', label: 'Prévues', numeric: true, value: (row) => row.planned },
  { key: 'sold', label: 'Vendues', numeric: true, value: (row) => row.sold },
  { key: 'available', label: 'En stock', numeric: true, value: (row) => row.available },
  { key: 'incoming', label: 'En route', numeric: true, value: (row) => row.incoming },
  { key: 'drafted', label: 'En brouillon', numeric: true, value: (row) => row.drafted },
  { key: 'need', label: 'À acheter', numeric: true, value: (row) => row.need },
];

/**
 * **Le plan de ventes d'une saison** (`plan-stock.md`, § 10.3 bis) : la quantité
 * visée, répartie par taille, et ce qu'il reste à acheter. Ce qui manque pour
 * répartir se dit sur la ligne. **1 appel** à l'ouverture.
 */
@Component({
  selector: 'app-sales-plan-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldDataTableRowDetailDirective,
    FoldDataTableRowNoteDirective,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    ReadingSection,
    RouterLink,
  ],
  templateUrl: './sales-plan-card.html',
  styleUrl: './sales-plan-card.scss',
})
export class SalesPlanCard {
  private readonly api = inject(SeasonsService);

  readonly seasonId = input.required<string>();

  protected readonly reading = new Reading(() => this.api.salesPlan(this.seasonId()));
  protected readonly products = computed(() => this.reading.value()?.products ?? []);
  protected readonly columns = COLUMNS;
  protected readonly lineColumns = LINE_COLUMNS;
  protected readonly rowKey = (row: Product): string => row.productId;
  protected readonly lineKey = (row: Line): string => row.sku;
  protected readonly hasNote = (row: Product): boolean =>
    row.missing !== null || row.sizesWithoutWeight.length > 0;
  protected readonly nameOf = (row: Product): string => knownName(row.productName);
  protected readonly gapOf = planGapLabel;

  constructor() {
    effect(() => {
      this.seasonId();
      untracked(() => void this.reading.restart());
    });
  }

  /** Typage du gabarit : `let-row` d'un tiroir fold n'est pas typé. */
  protected productOf(row: Product): Product {
    return row;
  }

  /** D'où viennent les chiffres d'un produit, une phrase par source. */
  protected sourcesOf(row: Product): readonly string[] {
    return [
      row.carryOver
        ? 'Produit permanent : il se recommande selon ses ventes, pas selon ce plan.'
        : null,
      curveSourceLabel(row),
      referenceLabel(row),
    ].filter((line) => line !== null);
  }
}
