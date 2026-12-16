import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopCurrencyView,
  FolieShopDestinationWarehouseView,
  FolieShopDirectoryCategoriesView,
  FolieShopDirectoryCategoryView,
  FolieShopDirectoryProductsView,
  FolieShopDirectoryProductView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { PURCHASING_BASE } from './purchasing-api';

/** Le plus par page (`PAGE_MAX` du serveur, vérifié le 2026-12-16). */
const PAGE = 200;

/** Les entrepôts en service, ou la panne qui les cache. */
export type WarehousesRead =
  | { readonly state: 'ready'; readonly warehouses: readonly FolieShopDestinationWarehouseView[] }
  | { readonly state: 'failed' };

/**
 * **Ce que les achats proposent à choisir** (`plan-stock.md`, § 4.3, § 4.6,
 * § 10.3 bis) : l'entrepôt de destination, la devise, un produit, une
 * catégorie. Sous le droit `folie_shop_purchasing` seul : ni celui du stock, ni
 * celui du catalogue.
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

  /** Par nom ; jamais un supprimé, un archivé seulement demandé. 1 appel par page de 200. */
  async products(withArchived: boolean): Promise<readonly FolieShopDirectoryProductView[]> {
    return everyPage((offset) =>
      firstValueFrom(
        this.http.get<FolieShopDirectoryProductsView>(`${PURCHASING_BASE}/products`, {
          params: { withArchived, offset, limit: PAGE },
        }),
      ),
    );
  }

  /** Par nom ; ni archivées ni supprimées. 1 appel par page de 200. */
  async categories(): Promise<readonly FolieShopDirectoryCategoryView[]> {
    return everyPage((offset) =>
      firstValueFrom(
        this.http.get<FolieShopDirectoryCategoriesView>(`${PURCHASING_BASE}/categories`, {
          params: { offset, limit: PAGE },
        }),
      ),
    );
  }
}

/** La première page dit combien il y en a ; les autres partent ensemble. */
async function everyPage<T>(
  read: (offset: number) => Promise<{ readonly total: number; readonly rows: readonly T[] }>,
): Promise<readonly T[]> {
  const first = await read(0);
  const offsets: number[] = [];
  for (let offset = PAGE; offset < first.total; offset += PAGE) {
    offsets.push(offset);
  }
  const others = await Promise.all(offsets.map(read));
  return [first, ...others].flatMap(({ rows }) => rows);
}

/** Le nom d'un entrepôt ; un entrepôt archivé depuis n'est pas dans la liste. */
export function warehouseName(read: WarehousesRead, id: string): string {
  const found =
    read.state === 'ready' ? read.warehouses.find((warehouse) => warehouse.id === id) : undefined;
  return found?.name ?? 'Nom indisponible';
}
