import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import type { FolieShopItemFlowView } from '@lfd/backoffice-contracts';
import {
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { eurosLabel, signedEurosLabel } from '../../data/stock-euros';
import type { DayRange } from '../data/days';
import { PagedReading } from '../data/paged-reading';
import { StockValueService } from '../data/stock-value.service';
import { ARTICLE_COLUMNS, flowSteps, type FlowStep } from '../data/value-words';
import { PagedSection } from '../paged-section/paged-section';

const STEP_COLUMNS: readonly FoldTableColumn<FlowStep>[] = [
  { key: 'label', label: 'Étape', value: (row) => row.label },
  { key: 'detail', label: 'Ce que c’est', value: (row) => row.detail },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (row) => row.pieces },
  { key: 'value', label: 'Valeur', numeric: true, value: (row) => row.value },
];

function amount(
  key: 'opening' | 'entries' | 'exits' | 'losses' | 'closing',
  label: string,
): FoldTableColumn<FolieShopItemFlowView> {
  const words = key === 'opening' || key === 'closing' ? eurosLabel : signedEurosLabel;
  return { key, label, numeric: true, value: (row) => words(row[key].valueMillicents) };
}

const ITEM_COLUMNS: readonly FoldTableColumn<FolieShopItemFlowView>[] = [
  ...ARTICLE_COLUMNS,
  amount('opening', 'Au début'),
  amount('entries', 'Entrées'),
  amount('exits', 'Sorties'),
  amount('losses', 'Pertes'),
  {
    key: 'revaluations',
    label: 'Revalorisations',
    numeric: true,
    value: (row) => signedEurosLabel(row.revaluationsMillicents),
  },
  amount('closing', 'À la fin'),
];

/**
 * **De la valeur du début à celle de la fin** (`plan-stock.md`, § 9.3), pour
 * tout le stock puis par article. Les écarts de coût n'y sont pas : ils ne
 * changent pas la valeur. **1 appel** par période et par page.
 */
@Component({
  selector: 'app-value-flow-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCardComponent, FoldDataTableComponent, FoldElementTitleComponent, PagedSection],
  templateUrl: './value-flow-card.html',
  styleUrl: './value-flow-card.scss',
})
export class ValueFlowCard {
  private readonly api = inject(StockValueService);
  readonly days = input.required<DayRange>();
  readonly today = input.required<string>();

  protected readonly reading = new PagedReading((page) => this.api.period(this.days(), page));
  protected readonly stepColumns = STEP_COLUMNS;
  protected readonly itemColumns = ITEM_COLUMNS;
  protected readonly stepKey = (row: FlowStep): string => row.key;
  protected readonly itemKey = (row: FolieShopItemFlowView): string => row.sku;
  protected readonly steps = computed(() => {
    const value = this.reading.value();
    return value === null ? [] : flowSteps(value.totals, value, this.today());
  });
  protected readonly variation = computed(() =>
    signedEurosLabel(this.reading.value()?.totals.variationMillicents ?? '0'),
  );
  protected readonly items = computed(() => this.reading.value()?.items ?? []);

  constructor() {
    effect(() => {
      this.days();
      untracked(() => void this.reading.restart());
    });
  }
}
