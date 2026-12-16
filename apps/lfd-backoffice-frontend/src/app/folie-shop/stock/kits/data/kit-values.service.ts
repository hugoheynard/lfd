import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { FolieShopKitOrderValueView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

/**
 * **Ce que valent des kits assemblés** (`plan-stock.md`, § 7.5), sous le droit
 * `folie_shop_stock_value` : un écran ne l'appelle qu'après avoir lu ce droit.
 */
@Injectable({ providedIn: 'root' })
export class KitValuesService {
  private readonly http = inject(HttpClient);

  async one(orderId: string): Promise<FolieShopKitOrderValueView> {
    return firstValueFrom(
      this.http.get<FolieShopKitOrderValueView>(
        `${FOLIE_SHOP_ADMIN_BASE}/stock-value/kit-orders/${segment(orderId)}`,
      ),
    );
  }
}
