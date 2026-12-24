import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  ClientSearchView,
  InvoiceSearchHit,
  ProductSearchView,
} from '@lfd/backoffice-contracts';
import type { AdminOrderRow } from '@lfd/contracts';
import type { CatalogueSearchView } from '@lfd/pim-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';
import { AdminOrdersService } from '../../commandes/orders.service';
import { API_BASE_URL } from '../../pim/data/api';
import type { SearchRequest } from './search-request';

/** L'en-tête propose, il ne liste pas : la liste des commandes montre le reste. */
const ORDERS_LIMIT = 5;

/**
 * Les lectures de la recherche globale. Séparées parce qu'elles n'ont pas le
 * même droit : qui ne lit pas les commandes cherche quand même un client.
 */
@Injectable({ providedIn: 'root' })
export class GlobalSearchService {
  private readonly http = inject(HttpClient);
  private readonly pimBase = inject(API_BASE_URL);
  private readonly orderList = inject(AdminOrdersService);

  /** Les clients professionnels et leurs interlocuteurs. */
  clients(q: string): Promise<ClientSearchView> {
    return firstValueFrom(
      this.http.get<ClientSearchView>(`${B2B_API_BASE}/admin/companies/search`, { params: { q } }),
    );
  }

  /** Les fiches produit et les catégories du référentiel. */
  catalogue(q: string): Promise<CatalogueSearchView> {
    return firstValueFrom(
      this.http.get<CatalogueSearchView>(`${this.pimBase}/catalogue/search`, { params: { q } }),
    );
  }

  /** Les produits vendus ou servis, pour leurs statistiques : un retiré s'y trouve encore. */
  sales(q: string): Promise<ProductSearchView> {
    return firstValueFrom(
      this.http.get<ProductSearchView>(`${B2B_API_BASE}/admin/growth/products/search`, {
        params: { q },
      }),
    );
  }

  /** Les factures et avoirs : un morceau de numéro, ou un total exact. */
  invoices(request: SearchRequest): Promise<readonly InvoiceSearchHit[]> {
    return firstValueFrom(
      this.http.get<readonly InvoiceSearchHit[]>(
        `${B2B_API_BASE}/admin/accounting/invoice-search`,
        {
          params: 'text' in request ? { q: request.text } : { totalCents: request.totalCents },
        },
      ),
    );
  }

  /**
   * Les commandes : numéro, référence du client, société ou personne, ou total
   * exact — la plus récente d'abord.
   */
  async orders(request: SearchRequest): Promise<readonly AdminOrderRow[]> {
    const filter = 'text' in request ? { q: request.text } : { totalCents: request.totalCents };
    return (await this.orderList.list({ ...filter, limit: ORDERS_LIMIT })).rows;
  }
}
