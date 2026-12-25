import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  BasketClientele,
  BasketGrain,
  DormantProductsView,
  ProductClientsView,
  ProductCompanionsView,
  ProductSalesTrendView,
  ProductSalesView,
  ProductTrendView,
  RevenueGrain,
  RevenuePeriodKey,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';

type Params = Readonly<Record<string, string>>;

/** Ce qui est `null` n’est pas envoyé : le serveur a ses défauts. */
function paramsOf(values: Readonly<Record<string, string | null>>): Params {
  return Object.fromEntries(
    Object.entries(values).filter((entry): entry is [string, string] => entry[1] !== null),
  );
}

const PRODUCTS = `${B2B_API_BASE}/admin/growth/products`;

/**
 * Les ventes par produit — `GET /admin/growth/products/…`, sous
 * `b2b_growth:read` (`documentation/commandes/les-ventes-par-produit.md`).
 * Transport pur.
 */
@Injectable({ providedIn: 'root' })
export class ProductSalesService {
  private readonly http = inject(HttpClient);

  /** `month` (`AAAA-MM`) lit un mois passé entier ; absent, le mois en cours. */
  read(
    period: RevenuePeriodKey,
    month: string | null = null,
    clientele: BasketClientele | null = null,
  ): Promise<ProductSalesView> {
    return firstValueFrom(
      this.http.get<ProductSalesView>(PRODUCTS, {
        params: paramsOf({ period, month, clientele }),
      }),
    );
  }

  /** Huit semaines ou douze mois, par famille et par produit. */
  trend(grain: BasketGrain, clientele: BasketClientele | null): Promise<ProductSalesTrendView> {
    return firstValueFrom(
      this.http.get<ProductSalesTrendView>(`${PRODUCTS}/trend`, {
        params: paramsOf({ grain, clientele }),
      }),
    );
  }

  companions(
    sku: string,
    period: RevenuePeriodKey,
    month: string | null,
    clientele: BasketClientele | null,
  ): Promise<ProductCompanionsView> {
    return firstValueFrom(
      this.http.get<ProductCompanionsView>(`${PRODUCTS}/${encodeURIComponent(sku)}/companions`, {
        params: paramsOf({ period, month, clientele }),
      }),
    );
  }

  bars(
    sku: string,
    grain: RevenueGrain,
    clientele: BasketClientele | null = null,
  ): Promise<ProductTrendView> {
    return firstValueFrom(
      this.http.get<ProductTrendView>(`${PRODUCTS}/${encodeURIComponent(sku)}/bars`, {
        params: paramsOf({ grain, clientele }),
      }),
    );
  }

  clients(
    sku: string,
    period: RevenuePeriodKey,
    month: string | null = null,
    clientele: BasketClientele | null = null,
  ): Promise<ProductClientsView> {
    return firstValueFrom(
      this.http.get<ProductClientsView>(`${PRODUCTS}/${encodeURIComponent(sku)}/clients`, {
        params: paramsOf({ period, month, clientele }),
      }),
    );
  }

  dormant(days: number): Promise<DormantProductsView> {
    return firstValueFrom(
      this.http.get<DormantProductsView>(`${PRODUCTS}/dormant`, { params: { days } }),
    );
  }
}
