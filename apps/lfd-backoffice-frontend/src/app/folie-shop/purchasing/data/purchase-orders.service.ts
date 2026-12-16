import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AddFolieShopPackLinePayload,
  ChangeFolieShopEstimatedArrivalPayload,
  ChangeFolieShopOrderSeasonPayload,
  ChangeFolieShopSupplierReferencePayload,
  DraftFolieShopPurchaseOrderPayload,
  FolieShopCreatedView,
  FolieShopItemToShipView,
  FolieShopPurchaseOrderStatus,
  FolieShopPurchaseOrderSummaryView,
  FolieShopPurchaseOrderView,
  FolieShopSkuPieces,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../shared/gesture-intents';
import { segment } from '../../data/folie-shop-api';
import { PURCHASING_BASE } from './purchasing-api';

const ORDERS = `${PURCHASING_BASE}/orders`;

function orderPath(id: string): string {
  return `${ORDERS}/${segment(id)}`;
}

function linePath(id: string, lineId: string): string {
  return `${orderPath(id)}/lines/${segment(lineId)}`;
}

/**
 * **Les commandes fournisseur** (`plan-stock.md`, § 4.3), sous le droit
 * `folie_shop_purchasing` : aucun prix n'y passe, ils ont leur service
 * ({@link PurchasingValueService}).
 */
@Injectable({ providedIn: 'root' })
export class PurchaseOrdersService {
  private readonly http = inject(HttpClient);

  async list(
    status: FolieShopPurchaseOrderStatus,
  ): Promise<readonly FolieShopPurchaseOrderSummaryView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopPurchaseOrderSummaryView[]>(ORDERS, { params: { status } }),
    );
  }

  async one(id: string): Promise<FolieShopPurchaseOrderView> {
    return firstValueFrom(this.http.get<FolieShopPurchaseOrderView>(orderPath(id)));
  }

  /** Ce que les commandes passées d'un fournisseur ont encore à mettre en conteneur. */
  async toShip(supplierId: string): Promise<readonly FolieShopItemToShipView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopItemToShipView[]>(`${PURCHASING_BASE}/to-ship`, {
        params: { supplierId },
      }),
    );
  }

  async draft(
    payload: DraftFolieShopPurchaseOrderPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(ORDERS, payload, intentOptions(intentKey)),
    );
  }

  async addPieceLine(
    id: string,
    payload: FolieShopSkuPieces,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(
        `${orderPath(id)}/lines/pieces`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  async addPackLine(
    id: string,
    payload: AddFolieShopPackLinePayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(
        `${orderPath(id)}/lines/packs`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  async removeLine(id: string, lineId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${linePath(id, lineId)}/remove`, {}));
  }

  /** `pieces` : ce que le fournisseur livrera en tout, pas ce qu'on enlève. */
  async reduceLine(id: string, lineId: string, payload: FolieShopSkuPieces): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${linePath(id, lineId)}/pieces`, payload));
  }

  async changeEstimatedArrival(id: string, estimatedArrivalOn: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${orderPath(id)}/estimated-arrival`, {
        estimatedArrivalOn,
      } satisfies ChangeFolieShopEstimatedArrivalPayload),
    );
  }

  async changeSupplierReference(id: string, supplierReference: string | null): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${orderPath(id)}/supplier-reference`, {
        supplierReference,
      } satisfies ChangeFolieShopSupplierReferencePayload),
    );
  }

  /** Sur un brouillon seulement ; `null` l'en détache. */
  async changeSeason(id: string, seasonId: string | null): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${orderPath(id)}/season`, {
        seasonId,
      } satisfies ChangeFolieShopOrderSeasonPayload),
    );
  }

  async place(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${orderPath(id)}/place`, {}));
  }

  async cancel(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${orderPath(id)}/cancel`, {}));
  }

  async close(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${orderPath(id)}/close`, {}));
  }
}
