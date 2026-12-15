import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { FolieShopItemStockView, FolieShopStockWithBinsView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock`;

/**
 * **Les soldes du stock** (`plan-stock.md`, § 5.3, § 5.5) : par article, ou
 * par emplacement. Des pièces et des dates, aucune valeur.
 */
@Injectable({ providedIn: 'root' })
export class StockLevelsService {
  private readonly http = inject(HttpClient);

  /** Un article à chaque emplacement, et ce qui arrive. Inconnu, il rend des listes vides. */
  async item(sku: string): Promise<FolieShopItemStockView> {
    return firstValueFrom(this.http.get<FolieShopItemStockView>(`${BASE}/items/${segment(sku)}`));
  }

  /** Tout ce qu'un emplacement tient, adresse par adresse. */
  async at(locationId: string): Promise<readonly FolieShopStockWithBinsView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopStockWithBinsView[]>(
        `${BASE}/locations/${segment(locationId)}/items`,
      ),
    );
  }
}
