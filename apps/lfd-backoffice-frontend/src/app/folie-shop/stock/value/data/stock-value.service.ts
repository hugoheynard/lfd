import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopCostVariancesView,
  FolieShopCurrentStockValueView,
  FolieShopItemStockValueView,
  FolieShopPastStockValueView,
  FolieShopSalesCostsView,
  FolieShopStockLossesView,
  FolieShopStockPeriodView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { attachmentFileName } from '../../../../shared/download/content-disposition';
import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';
import type { DayRange } from './days';
import type { PageQuery } from './paged-reading';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock-value`;

/**
 * **Ce que vaut le stock** (`plan-stock.md`, § 9.3), sous le droit
 * `folie_shop_stock_value` : un écran ne l'appelle qu'après avoir lu ce droit.
 * Que des lectures.
 */
@Injectable({ providedIn: 'root' })
export class StockValueService {
  private readonly http = inject(HttpClient);

  current(page: PageQuery): Promise<FolieShopCurrentStockValueView> {
    return this.read('current', { ...page });
  }

  /** À la fin d'un jour passé ; aujourd'hui est refusé. */
  past(day: string, page: PageQuery): Promise<FolieShopPastStockValueView> {
    return this.read('past', { day, ...page });
  }

  item(sku: string): Promise<FolieShopItemStockValueView> {
    return this.read(`items/${segment(sku)}`, {});
  }

  period(days: DayRange, page: PageQuery): Promise<FolieShopStockPeriodView> {
    return this.read('period', { ...days, ...page });
  }

  salesCosts(days: DayRange, page: PageQuery): Promise<FolieShopSalesCostsView> {
    return this.read('sales-costs', { ...days, ...page });
  }

  losses(days: DayRange, page: PageQuery): Promise<FolieShopStockLossesView> {
    return this.read('losses', { ...days, ...page });
  }

  variances(days: DayRange, page: PageQuery): Promise<FolieShopCostVariancesView> {
    return this.read('variances', { ...days, ...page });
  }

  /** Le CSV d'un mois fini (`AAAA-MM`), sous le nom que le serveur lui donne. */
  async monthExport(month: string): Promise<{ readonly blob: Blob; readonly fileName: string }> {
    const response = await firstValueFrom(
      this.http.get(`${BASE}/month-export`, {
        params: { month },
        responseType: 'blob',
        observe: 'response',
      }),
    );
    if (response.body === null) {
      throw new Error('Le fichier est arrivé sans contenu.');
    }
    return {
      blob: response.body,
      fileName:
        attachmentFileName(response.headers.get('Content-Disposition')) ??
        `folie-shop-stock-${month}.csv`,
    };
  }

  private read<T>(path: string, params: Readonly<Record<string, string | number>>): Promise<T> {
    return firstValueFrom(this.http.get<T>(`${BASE}/${path}`, { params }));
  }
}
