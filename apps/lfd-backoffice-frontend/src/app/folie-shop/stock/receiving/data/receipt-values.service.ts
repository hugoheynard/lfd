import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopReceiptValueView,
  SetFolieShopReceiptRatePayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock-value/receipts`;

/**
 * **Le change et la valeur d'une réception** (`plan-stock.md`, § 4.6, § 9.1),
 * sous le droit `folie_shop_stock_value` : un écran ne l'appelle qu'après
 * avoir lu ce droit.
 */
@Injectable({ providedIn: 'root' })
export class ReceiptValuesService {
  private readonly http = inject(HttpClient);

  async one(id: string): Promise<FolieShopReceiptValueView> {
    return firstValueFrom(this.http.get<FolieShopReceiptValueView>(`${BASE}/${segment(id)}`));
  }

  async setRate(
    id: string,
    currencyCode: string,
    payload: SetFolieShopReceiptRatePayload,
  ): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${BASE}/${segment(id)}/rates/${segment(currencyCode)}`, payload),
    );
  }
}
