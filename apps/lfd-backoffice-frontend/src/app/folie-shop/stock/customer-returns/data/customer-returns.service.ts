import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopCreatedView,
  FolieShopCustomerReturnView,
  RecordFolieShopCustomerReturnPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/customer-returns`;

/** **Les retours clients** (`plan-stock.md`, § 7.3), sous le droit `folie_shop_stock` : des pièces, aucune valeur. */
@Injectable({ providedIn: 'root' })
export class CustomerReturnsService {
  private readonly http = inject(HttpClient);

  /** Les 200 derniers. @param orderLineRef ceux de cette ligne, au caractère près ; `null` : tous. */
  async list(orderLineRef: string | null): Promise<readonly FolieShopCustomerReturnView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopCustomerReturnView[]>(BASE, {
        params: orderLineRef === null ? {} : { orderLineRef },
      }),
    );
  }

  async one(id: string): Promise<FolieShopCustomerReturnView> {
    return firstValueFrom(this.http.get<FolieShopCustomerReturnView>(`${BASE}/${segment(id)}`));
  }

  async record(
    payload: RecordFolieShopCustomerReturnPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }
}
