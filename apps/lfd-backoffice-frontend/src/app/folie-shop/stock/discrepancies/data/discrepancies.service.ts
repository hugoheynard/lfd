import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CountFolieShopDiscrepanciesPayload,
  FolieShopCreatedView,
  FolieShopStockDiscrepancyView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/discrepancies`;

/** **Les écarts ouverts par les ventes** (`plan-stock.md`, § 8), sous le droit `folie_shop_stock`. */
@Injectable({ providedIn: 'root' })
export class DiscrepanciesService {
  private readonly http = inject(HttpClient);

  async open(): Promise<readonly FolieShopStockDiscrepancyView[]> {
    return firstValueFrom(this.http.get<readonly FolieShopStockDiscrepancyView[]>(BASE));
  }

  /** Ouvre l'inventaire de tous les articles en écart d'une boutique. */
  async countAll(locationId: string, intentKey: string): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(
        `${BASE}/count`,
        { locationId, skus: null } satisfies CountFolieShopDiscrepanciesPayload,
        intentOptions(intentKey),
      ),
    );
  }
}
