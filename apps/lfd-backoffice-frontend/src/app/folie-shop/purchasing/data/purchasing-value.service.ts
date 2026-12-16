import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AddFolieShopLandedCostPayload,
  FolieShopCreatedView,
  FolieShopLandedCostsView,
  FolieShopPurchaseOrderPricingView,
  ReverseFolieShopLandedCostPayload,
  SetFolieShopUnitPricePayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../shared/gesture-intents';
import { segment } from '../../data/folie-shop-api';
import { PURCHASING_BASE } from './purchasing-api';

const PRICES = `${PURCHASING_BASE}/order-prices`;
const COSTS = `${PURCHASING_BASE}/shipment-costs`;

/**
 * **Ce que les achats coûtent** : les prix d'une commande et les frais
 * d'approche d'un conteneur (`plan-stock.md`, § 4.3, § 4.5). Sous le droit
 * `folie_shop_stock_value` : un écran ne l'appelle qu'après avoir lu ce droit.
 */
@Injectable({ providedIn: 'root' })
export class PurchasingValueService {
  private readonly http = inject(HttpClient);

  async pricingOf(orderId: string): Promise<FolieShopPurchaseOrderPricingView> {
    return firstValueFrom(
      this.http.get<FolieShopPurchaseOrderPricingView>(`${PRICES}/${segment(orderId)}`),
    );
  }

  async setUnitPrice(orderId: string, lineId: string, unitPriceMinor: number): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${PRICES}/${segment(orderId)}/lines/${segment(lineId)}`, {
        unitPriceMinor,
      } satisfies SetFolieShopUnitPricePayload),
    );
  }

  async costsOf(shipmentId: string): Promise<FolieShopLandedCostsView> {
    return firstValueFrom(
      this.http.get<FolieShopLandedCostsView>(`${COSTS}/${segment(shipmentId)}`),
    );
  }

  async addCost(
    shipmentId: string,
    payload: AddFolieShopLandedCostPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(
        `${COSTS}/${segment(shipmentId)}`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Connu après la réception : il revalorise le stock aussitôt. */
  async addLateCost(
    shipmentId: string,
    payload: AddFolieShopLandedCostPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(
        `${COSTS}/${segment(shipmentId)}/late`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  async reverseLateCost(shipmentId: string, costId: string, reason: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${COSTS}/${segment(shipmentId)}/${segment(costId)}/reverse`, {
        reason,
      } satisfies ReverseFolieShopLandedCostPayload),
    );
  }

  async withdrawCost(shipmentId: string, costId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${COSTS}/${segment(shipmentId)}/${segment(costId)}/withdraw`, {}),
    );
  }
}
