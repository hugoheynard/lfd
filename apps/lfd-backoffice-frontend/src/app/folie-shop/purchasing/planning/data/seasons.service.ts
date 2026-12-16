import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopCreatedView,
  FolieShopListedStatus,
  FolieShopSalesPlanView,
  FolieShopSeasonDetails,
  FolieShopSeasonSummaryView,
  FolieShopSeasonView,
  FolieShopSellThroughView,
  SetFolieShopSeasonProductPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { segment } from '../../../data/folie-shop-api';
import { PURCHASING_BASE } from '../../data/purchasing-api';

const SEASONS = `${PURCHASING_BASE}/seasons`;

function seasonPath(id: string): string {
  return `${SEASONS}/${segment(id)}`;
}

/**
 * **Les saisons** (`documentation/folie-shop/plan-stock.md`, § 10.3 bis), sous
 * le droit `folie_shop_purchasing` : des pièces, aucun montant. Seule la
 * création porte une clé d'intention ; les autres gestes posent un état.
 */
@Injectable({ providedIn: 'root' })
export class SeasonsService {
  private readonly http = inject(HttpClient);

  async list(status: FolieShopListedStatus): Promise<readonly FolieShopSeasonSummaryView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopSeasonSummaryView[]>(SEASONS, { params: { status } }),
    );
  }

  async one(id: string): Promise<FolieShopSeasonView> {
    return firstValueFrom(this.http.get<FolieShopSeasonView>(seasonPath(id)));
  }

  async salesPlan(id: string): Promise<FolieShopSalesPlanView> {
    return firstValueFrom(this.http.get<FolieShopSalesPlanView>(`${seasonPath(id)}/sales-plan`));
  }

  async sellThrough(id: string): Promise<FolieShopSellThroughView> {
    return firstValueFrom(
      this.http.get<FolieShopSellThroughView>(`${seasonPath(id)}/sell-through`),
    );
  }

  async declare(payload: FolieShopSeasonDetails, intentKey: string): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(SEASONS, payload, intentOptions(intentKey)),
    );
  }

  async change(id: string, payload: FolieShopSeasonDetails): Promise<void> {
    await firstValueFrom(this.http.patch<void>(seasonPath(id), payload));
  }

  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${seasonPath(id)}/archive`, {}));
  }

  async restore(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${seasonPath(id)}/restore`, {}));
  }

  /** Ajoute le produit à l'assortiment, ou remplace sa ligne entière. */
  async setProduct(
    id: string,
    productId: string,
    payload: SetFolieShopSeasonProductPayload,
  ): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${seasonPath(id)}/products/${segment(productId)}`, payload),
    );
  }

  async removeProduct(id: string, productId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${seasonPath(id)}/products/${segment(productId)}/remove`, {}),
    );
  }
}
