import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  BillableArticlePricesView,
  BillableArticlesView,
  BillableOneOffBuyer,
  PriceCompanyArticlesPayload,
  PriceOneOffArticlesPayload,
  SearchCompanyArticlesPayload,
  SearchOneOffArticlesPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../../api/api-config';
import type { BuyerDraft } from './manual-invoice-issue';

const URL = `${B2B_API_BASE}/admin/accounting/manual-invoices/articles`;

/** L'acheteur dont on demande les prix : un client, ou un ponctuel. */
export type BillableBuyer =
  { readonly kind: 'company'; readonly companyId: string } | BillableOneOffBuyer;

/** L'acheteur saisi, tel qu'il se tarife ; `null` tant qu'il n'est pas choisi. */
export function billableBuyerOf(draft: BuyerDraft): BillableBuyer | null {
  switch (draft.mode) {
    case 'company':
      return draft.companyId === null ? null : { kind: 'company', companyId: draft.companyId };
    case 'one_off_existing':
      return draft.oneOffBuyerId === null
        ? null
        : { kind: 'existing', oneOffBuyerId: draft.oneOffBuyerId };
    case 'one_off_new':
      return { kind: draft.newBuyer.kind };
  }
}

/**
 * **Les articles des catalogues pour une ligne de facture libre**
 * (`plan-articles-de-la-facture-libre.md`, § 2.4). Transport pur : il choisit
 * la famille de routes, celle d'un client demandant aussi `b2b_pricing:read`.
 */
@Injectable({ providedIn: 'root' })
export class BillableArticlesService {
  private readonly http = inject(HttpClient);

  search(buyer: BillableBuyer, text: string): Promise<BillableArticlesView> {
    if (buyer.kind === 'company') {
      const payload: SearchCompanyArticlesPayload = { companyId: buyer.companyId, text };
      return firstValueFrom(this.http.post<BillableArticlesView>(`${URL}/company/search`, payload));
    }
    const payload: SearchOneOffArticlesPayload = { buyer, text };
    return firstValueFrom(this.http.post<BillableArticlesView>(`${URL}/one-off/search`, payload));
  }

  prices(
    buyer: BillableBuyer,
    lines: PriceCompanyArticlesPayload['lines'],
  ): Promise<BillableArticlePricesView> {
    if (buyer.kind === 'company') {
      const payload: PriceCompanyArticlesPayload = { companyId: buyer.companyId, lines };
      return firstValueFrom(
        this.http.post<BillableArticlePricesView>(`${URL}/company/prices`, payload),
      );
    }
    const payload: PriceOneOffArticlesPayload = { buyer, lines };
    return firstValueFrom(
      this.http.post<BillableArticlePricesView>(`${URL}/one-off/prices`, payload),
    );
  }
}
