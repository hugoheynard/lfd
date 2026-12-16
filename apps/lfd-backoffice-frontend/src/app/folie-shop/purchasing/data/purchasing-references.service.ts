import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopCurrencyView,
  FolieShopDestinationWarehouseView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { PURCHASING_BASE } from './purchasing-api';

/** Les entrepôts en service, ou la panne qui les cache. */
export type WarehousesRead =
  | { readonly state: 'ready'; readonly warehouses: readonly FolieShopDestinationWarehouseView[] }
  | { readonly state: 'failed' };

/**
 * **Ce que les achats proposent à choisir** (`plan-stock.md`, § 4.3, § 4.6) :
 * l'entrepôt de destination et la devise. Sous le droit
 * `folie_shop_purchasing` : celui du stock n'est pas demandé.
 */
@Injectable({ providedIn: 'root' })
export class PurchasingReferencesService {
  private readonly http = inject(HttpClient);

  async warehouses(): Promise<WarehousesRead> {
    try {
      const warehouses = await firstValueFrom(
        this.http.get<readonly FolieShopDestinationWarehouseView[]>(
          `${PURCHASING_BASE}/warehouses`,
        ),
      );
      return { state: 'ready', warehouses };
    } catch {
      return { state: 'failed' };
    }
  }

  /** Toute autre devise est refusée à la saisie. */
  async currencies(): Promise<readonly FolieShopCurrencyView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopCurrencyView[]>(`${PURCHASING_BASE}/currencies`),
    );
  }
}

/** Le nom d'un entrepôt ; un entrepôt archivé depuis n'est pas dans la liste. */
export function warehouseName(read: WarehousesRead, id: string): string {
  const found =
    read.state === 'ready' ? read.warehouses.find((warehouse) => warehouse.id === id) : undefined;
  return found?.name ?? 'Nom indisponible';
}
