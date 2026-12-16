import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopArchivedProductStockView,
  FolieShopVariantWithoutStockView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE } from '../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/catalogue`;

/** **Le stock face au catalogue** (`plan-stock.md`, § 12) : deux lectures à la demande. */
@Injectable({ providedIn: 'root' })
export class StockCatalogueService {
  private readonly http = inject(HttpClient);

  async archivedProducts(): Promise<readonly FolieShopArchivedProductStockView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopArchivedProductStockView[]>(`${BASE}/archived-products`),
    );
  }

  async withoutStock(): Promise<readonly FolieShopVariantWithoutStockView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopVariantWithoutStockView[]>(`${BASE}/without-stock`),
    );
  }
}
