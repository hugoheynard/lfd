import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { FoldCardComponent, FoldElementTitleComponent, FoldPageLayoutComponent } from 'fold-ng';

import { parisToday } from '../../../../shared/paris-today';
import { StockTabs } from '../../stock-tabs/stock-tabs';
import { CostVariancesCard } from '../cost-variances-card/cost-variances-card';
import { type DayRange, monthToDate } from '../data/days';
import { LossesCard } from '../losses-card/losses-card';
import { MonthExportCard } from '../month-export-card/month-export-card';
import { PeriodForm } from '../period-form/period-form';
import { SalesCostsCard } from '../sales-costs-card/sales-costs-card';
import { ValueFlowCard } from '../value-flow-card/value-flow-card';

/**
 * **Ce qui a fait bouger la valeur du stock** sur une période
 * (`documentation/folie-shop/plan-stock.md`, § 9.3), et l'export d'un mois.
 * Les deux jours sont dans l'URL (`?du=&au=`) : revenir d'un document retrouve
 * la période. Sans eux, le mois en cours.
 *
 * À l'ouverture : **4 appels**, un par carte, chacune avec son état ; 1 de
 * plus par page. La route demande `folie_shop_stock_value`.
 */
@Component({
  selector: 'app-stock-period-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CostVariancesCard,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldPageLayoutComponent,
    LossesCard,
    MonthExportCard,
    PeriodForm,
    SalesCostsCard,
    StockTabs,
    ValueFlowCard,
  ],
  templateUrl: './stock-period-page.html',
  styleUrl: './stock-period-page.scss',
})
export class StockPeriodPage {
  private readonly router = inject(Router);

  readonly du = input<string>();
  readonly au = input<string>();

  protected readonly today = parisToday();
  readonly days = computed<DayRange>(() => {
    const standard = monthToDate(this.today);
    return { from: this.du() ?? standard.from, to: this.au() ?? standard.to };
  });

  async show({ from, to }: DayRange): Promise<void> {
    await this.router.navigate(['/folie-shop/stock/periode'], {
      queryParams: { du: from, au: to },
    });
  }
}
