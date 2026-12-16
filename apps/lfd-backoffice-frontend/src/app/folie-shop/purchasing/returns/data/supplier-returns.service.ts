import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  CreditFolieShopSupplierReturnPayload,
  DraftFolieShopSupplierReturnPayload,
  FolieShopCreatedView,
  FolieShopSupplierReturnLineKey,
  FolieShopSupplierReturnStatus,
  FolieShopSupplierReturnSummaryView,
  FolieShopSupplierReturnValueView,
  FolieShopSupplierReturnView,
  RefuseFolieShopSupplierReturnPayload,
  SetFolieShopSupplierReturnLinePayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { segment } from '../../../data/folie-shop-api';
import { PURCHASING_BASE } from '../../data/purchasing-api';

const RETURNS = `${PURCHASING_BASE}/supplier-returns`;
const VALUES = `${PURCHASING_BASE}/supplier-return-values`;

function returnPath(id: string): string {
  return `${RETURNS}/${segment(id)}`;
}

/**
 * **Les retours au fournisseur** (`plan-stock.md`, § 4.8), sous le droit
 * `folie_shop_purchasing`. `valueOf` et `credit` portent des montants : elles
 * demandent `folie_shop_stock_value`, que l'écran lit avant de les appeler.
 */
@Injectable({ providedIn: 'root' })
export class SupplierReturnsService {
  private readonly http = inject(HttpClient);

  async list(
    status: FolieShopSupplierReturnStatus,
  ): Promise<readonly FolieShopSupplierReturnSummaryView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopSupplierReturnSummaryView[]>(RETURNS, { params: { status } }),
    );
  }

  async one(id: string): Promise<FolieShopSupplierReturnView> {
    return firstValueFrom(this.http.get<FolieShopSupplierReturnView>(returnPath(id)));
  }

  async draft(
    payload: DraftFolieShopSupplierReturnPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(RETURNS, payload, intentOptions(intentKey)),
    );
  }

  async setLine(id: string, payload: SetFolieShopSupplierReturnLinePayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${returnPath(id)}/lines`, payload));
  }

  async removeLine(id: string, key: FolieShopSupplierReturnLineKey): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${returnPath(id)}/lines/remove`, key));
  }

  async ship(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${returnPath(id)}/ship`, {}));
  }

  async refuse(id: string, reason: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${returnPath(id)}/refuse`, {
        reason,
      } satisfies RefuseFolieShopSupplierReturnPayload),
    );
  }

  /** Abandonne le brouillon. */
  async cancel(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${returnPath(id)}/cancel`, {}));
  }

  async valueOf(id: string): Promise<FolieShopSupplierReturnValueView> {
    return firstValueFrom(
      this.http.get<FolieShopSupplierReturnValueView>(`${VALUES}/${segment(id)}`),
    );
  }

  async credit(id: string, payload: CreditFolieShopSupplierReturnPayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${VALUES}/${segment(id)}/credit`, payload));
  }
}
