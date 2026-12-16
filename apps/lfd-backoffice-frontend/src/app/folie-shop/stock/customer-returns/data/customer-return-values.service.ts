import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { FolieShopCustomerReturnValueView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

/**
 * **Ce que valent des pièces rendues** (`plan-stock.md`, § 7.3), sous le droit
 * `folie_shop_stock_value` : un écran ne l'appelle qu'après avoir lu ce droit.
 */
@Injectable({ providedIn: 'root' })
export class CustomerReturnValuesService {
  private readonly http = inject(HttpClient);

  async one(returnId: string): Promise<FolieShopCustomerReturnValueView> {
    return firstValueFrom(
      this.http.get<FolieShopCustomerReturnValueView>(
        `${FOLIE_SHOP_ADMIN_BASE}/stock-value/customer-returns/${segment(returnId)}`,
      ),
    );
  }
}
