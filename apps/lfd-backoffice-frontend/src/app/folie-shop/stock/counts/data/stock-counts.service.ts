import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FinishFolieShopStockCountPayload,
  FolieShopCreatedView,
  FolieShopStockCountStatus,
  FolieShopStockCountSummaryView,
  FolieShopStockCountView,
  OpenFolieShopStockCountPayload,
  RecordFolieShopStockCountScansPayload,
  RecountFolieShopStockLinePayload,
  SetFolieShopCountedLinePayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom, type Observable } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/counts`;

function countPath(id: string): string {
  return `${BASE}/${segment(id)}`;
}

/**
 * **Les inventaires** (`documentation/folie-shop/plan-stock.md`, § 5.8), sous
 * le droit `folie_shop_stock`. Un compté et une remise à zéro portent un
 * `entryId` tiré au poste : un renvoi ne relit pas un solde qui a bougé.
 */
@Injectable({ providedIn: 'root' })
export class StockCountsService {
  private readonly http = inject(HttpClient);

  /** 200 au plus, les derniers ouverts d'abord. */
  async list(
    status: FolieShopStockCountStatus,
  ): Promise<readonly FolieShopStockCountSummaryView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopStockCountSummaryView[]>(BASE, { params: { status } }),
    );
  }

  async one(id: string): Promise<FolieShopStockCountView> {
    return firstValueFrom(this.http.get<FolieShopStockCountView>(countPath(id)));
  }

  async open(
    payload: OpenFolieShopStockCountPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }

  /** Un flux, et non une promesse : la file annule un envoi resté sans réponse. */
  sendScans(id: string, payload: RecordFolieShopStockCountScansPayload): Observable<void> {
    return this.http.post<void>(`${countPath(id)}/scans`, payload);
  }

  async setCounted(id: string, payload: SetFolieShopCountedLinePayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${countPath(id)}/counted`, payload));
  }

  async recount(id: string, payload: RecountFolieShopStockLinePayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${countPath(id)}/recount`, payload));
  }

  async dismissScan(id: string, scanId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${countPath(id)}/scans/${segment(scanId)}/dismiss`, {}),
    );
  }

  /** Définitif : l'inventaire corrige le stock, ou attend une deuxième personne. */
  async finish(id: string, missingIsAbsent: boolean): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${countPath(id)}/finish`, {
        missingIsAbsent,
      } satisfies FinishFolieShopStockCountPayload),
    );
  }

  async cancel(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${countPath(id)}/cancel`, {}));
  }
}
