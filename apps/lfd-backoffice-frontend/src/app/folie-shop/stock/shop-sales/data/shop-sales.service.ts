import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopCreatedView,
  FolieShopShopSalesView,
  RecordFolieShopShopSalesPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/shop-sales`;

/** **Les ventes des boutiques** (`plan-stock.md`, § 8), sous le droit `folie_shop_stock` : des pièces, aucun montant. */
@Injectable({ providedIn: 'root' })
export class ShopSalesService {
  private readonly http = inject(HttpClient);

  /** Les jours les plus récents d'abord. `null` : toutes les boutiques. */
  async list(shopId: string | null): Promise<readonly FolieShopShopSalesView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopShopSalesView[]>(BASE, {
        params: shopId === null ? {} : { locationId: shopId },
      }),
    );
  }

  async one(id: string): Promise<FolieShopShopSalesView> {
    return firstValueFrom(this.http.get<FolieShopShopSalesView>(`${BASE}/${segment(id)}`));
  }

  async record(
    payload: RecordFolieShopShopSalesPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }
}
