import { inject, Injectable } from '@angular/core';
import type { FolieShopStockLocationView } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { StockLocationsService } from '../../stock/data/stock-locations.service';

/** Les emplacements en service, ou pourquoi on ne les a pas. */
export type WarehousesRead =
  | { readonly state: 'ready'; readonly locations: readonly FolieShopStockLocationView[] }
  | { readonly state: 'forbidden' }
  | { readonly state: 'failed' };

/**
 * **Les entrepôts vus des achats.** Une commande et un conteneur visent un
 * entrepôt, mais la seule lecture des emplacements est sous
 * `folie_shop_stock` (vérifié le 2026-12-15) : sans ce droit, aucun appel ne
 * part, et l'écran dit ce qui manque.
 */
@Injectable({ providedIn: 'root' })
export class PurchasingWarehousesService {
  private readonly permissions = inject(PermissionsStore);
  private readonly locations = inject(StockLocationsService);

  async read(): Promise<WarehousesRead> {
    if (!this.permissions.can('folie_shop_stock:read')) {
      return { state: 'forbidden' };
    }
    try {
      return { state: 'ready', locations: await this.locations.list('active') };
    } catch {
      return { state: 'failed' };
    }
  }
}

/** Le nom d'un entrepôt ; un entrepôt archivé depuis n'est pas dans la liste. */
export function warehouseName(read: WarehousesRead, id: string): string {
  const found =
    read.state === 'ready' ? read.locations.find((location) => location.id === id) : undefined;
  return found?.name ?? 'Nom indisponible';
}
