import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { FolieShopSeasonBudgetView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { codeLabel, currencyName } from '../../data/iso-names';
import { PlanRatePanel, type PlanRatePanelData } from '../plan-rate-panel/plan-rate-panel';

type Rate = FolieShopSeasonBudgetView['rates'][number];

const COLUMNS: readonly FoldTableColumn<Rate>[] = [
  {
    key: 'currency',
    label: 'Devise',
    value: ({ currencyCode }) => codeLabel(currencyCode, currencyName(currencyCode)),
  },
  {
    key: 'rate',
    label: '1 euro vaut',
    numeric: true,
    value: ({ perEuro, currencyCode }) => `${perEuro.replace('.', ',')} ${currencyCode}`,
  },
];

/**
 * **Les taux de plan d'une saison** (`plan-stock.md`, § 10.3 bis) : le même pour
 * toutes ses commandes, par devise. Une devise commandée sans taux n'est
 * comptée nulle part, et la carte le dit. Aucun appel : la page a tout lu.
 */
@Component({
  selector: 'app-plan-rates-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './plan-rates-card.html',
  styleUrl: './plan-rates-card.scss',
})
export class PlanRatesCard {
  private readonly panels = inject(FoldPanelHostService);

  readonly budget = input.required<FolieShopSeasonBudgetView>();
  readonly editable = input(false);
  /** Un taux a changé : le budget est à relire. */
  readonly changed = output();

  protected readonly rowKey = (row: Rate): string => row.currencyCode;
  protected readonly columns = computed<readonly FoldTableColumn<Rate>[]>(() =>
    this.editable() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );

  /** @param currencyCode la devise à régler ; `null` : en choisir une. */
  async edit(currencyCode: string | null): Promise<void> {
    const { seasonId, code, rates } = this.budget();
    const perEuro = rates.find((rate) => rate.currencyCode === currencyCode)?.perEuro ?? null;
    const done = await this.panels.open<PlanRatePanelData, true>(PlanRatePanel, {
      data: { seasonId, code, currencyCode, perEuro },
    }).closed;
    if (done === true) {
      this.changed.emit();
    }
  }
}
