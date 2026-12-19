import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  DormantProductsView,
  ProductClientsView,
  ProductSalesView,
  ProductTrendView,
  RevenueGrain,
  RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';

const PRODUCTS = `${B2B_API_BASE}/admin/growth/products`;

/**
 * Les ventes par produit — `GET /admin/growth/products/…`, sous
 * `b2b_growth:read` (`documentation/commandes/plan-analytics-produit.md`).
 * Transport pur.
 */
@Injectable({ providedIn: 'root' })
export class ProductSalesService {
  private readonly http = inject(HttpClient);

  /** `month` (`AAAA-MM`) lit un mois passé entier ; absent, le mois en cours. */
  read(period: RevenuePeriodKey, month: string | null = null): Promise<ProductSalesView> {
    return firstValueFrom(
      this.http.get<ProductSalesView>(PRODUCTS, {
        params: month === null ? { period } : { period, month },
      }),
    );
  }

  bars(sku: string, grain: RevenueGrain): Promise<ProductTrendView> {
    return firstValueFrom(
      this.http.get<ProductTrendView>(`${PRODUCTS}/${encodeURIComponent(sku)}/bars`, {
        params: { grain },
      }),
    );
  }

  clients(
    sku: string,
    period: RevenuePeriodKey,
    month: string | null = null,
  ): Promise<ProductClientsView> {
    return firstValueFrom(
      this.http.get<ProductClientsView>(`${PRODUCTS}/${encodeURIComponent(sku)}/clients`, {
        params: month === null ? { period } : { period, month },
      }),
    );
  }

  dormant(days: number): Promise<DormantProductsView> {
    return firstValueFrom(
      this.http.get<DormantProductsView>(`${PRODUCTS}/dormant`, { params: { days } }),
    );
  }
}
