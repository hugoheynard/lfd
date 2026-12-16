import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { RaiseFolieShopStockDoubtPayload } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE } from '../../../data/folie-shop-api';

/**
 * **« L'étagère est vide »** (`plan-stock.md`, § 10.4), sous le droit
 * `folie_shop_stock`. Aucune pièce ne bouge, et un renvoi rafraîchit le même
 * signalement : pas de clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class StockDoubtsService {
  private readonly http = inject(HttpClient);

  async raise(payload: RaiseFolieShopStockDoubtPayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${FOLIE_SHOP_ADMIN_BASE}/stock/doubts`, payload));
  }
}
