import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  DeclareFolieShopKitRecipePayload,
  FolieShopCreatedView,
  FolieShopKitOperation,
  FolieShopKitOrderPayload,
  FolieShopKitOrderView,
  FolieShopKitRecipeStatus,
  FolieShopKitRecipeView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const RECIPES = `${FOLIE_SHOP_ADMIN_BASE}/stock/kit-recipes`;
const ORDERS = `${FOLIE_SHOP_ADMIN_BASE}/stock/kit-orders`;

/** **Les kits** (`plan-stock.md`, § 7.5), sous le droit `folie_shop_stock` : des pièces, aucune valeur. */
@Injectable({ providedIn: 'root' })
export class KitsService {
  private readonly http = inject(HttpClient);

  async recipes(status: FolieShopKitRecipeStatus): Promise<readonly FolieShopKitRecipeView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopKitRecipeView[]>(RECIPES, { params: { status } }),
    );
  }

  async recipe(id: string): Promise<FolieShopKitRecipeView> {
    return firstValueFrom(this.http.get<FolieShopKitRecipeView>(`${RECIPES}/${segment(id)}`));
  }

  async declare(
    payload: DeclareFolieShopKitRecipePayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(RECIPES, payload, intentOptions(intentKey)),
    );
  }

  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${RECIPES}/${segment(id)}/archive`, {}));
  }

  /** Les 200 derniers. */
  async orders(): Promise<readonly FolieShopKitOrderView[]> {
    return firstValueFrom(this.http.get<readonly FolieShopKitOrderView[]>(ORDERS));
  }

  async order(id: string): Promise<FolieShopKitOrderView> {
    return firstValueFrom(this.http.get<FolieShopKitOrderView>(`${ORDERS}/${segment(id)}`));
  }

  async record(
    operation: FolieShopKitOperation,
    payload: FolieShopKitOrderPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(
        `${ORDERS}/${operation}`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }
}
