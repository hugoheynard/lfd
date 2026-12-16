import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopCountCadenceView,
  FolieShopCreatedView,
  FolieShopCycleCountListView,
  OpenFolieShopCycleCountPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/cycle-counts`;

/**
 * **L'inventaire tournant** (`documentation/folie-shop/plan-stock.md`,
 * § 10.4), sous le droit `folie_shop_stock`. Seule l'ouverture porte une clé
 * d'intention.
 */
@Injectable({ providedIn: 'root' })
export class CycleCountService {
  private readonly http = inject(HttpClient);

  /** La liste du jour : 30 articles au plus, le plus pressé d'abord. */
  async today(warehouseId: string): Promise<FolieShopCycleCountListView> {
    return firstValueFrom(
      this.http.get<FolieShopCycleCountListView>(`${BASE}/warehouses/${segment(warehouseId)}`),
    );
  }

  /** Rend l'inventaire ouvert. */
  async open(
    payload: OpenFolieShopCycleCountPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(`${BASE}/open`, payload, intentOptions(intentKey)),
    );
  }

  async cadence(): Promise<FolieShopCountCadenceView> {
    return firstValueFrom(this.http.get<FolieShopCountCadenceView>(`${BASE}/cadence`));
  }

  async setCadence(cadence: FolieShopCountCadenceView): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${BASE}/cadence`, cadence));
  }
}
