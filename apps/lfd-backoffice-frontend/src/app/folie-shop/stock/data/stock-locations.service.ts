import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AddFolieShopStockBinPayload,
  FolieShopCreatedView,
  FolieShopListedStatus,
  FolieShopStockLocationView,
  OpenFolieShopHostedLocationPayload,
  OpenFolieShopPhysicalLocationPayload,
  OpenFolieShopTransitPayload,
  RenameFolieShopStockLocationPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../data/folie-shop-api';
import { statusParams } from '../../data/reference-status';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/locations`;

function locationPath(id: string): string {
  return `${BASE}/${segment(id)}`;
}

/**
 * **Les emplacements du stock et leurs adresses** —
 * `/folie-shop/admin/stock/locations` (`documentation/folie-shop/plan-stock.md`,
 * § 5.1–5.2), sous le droit `folie_shop_stock`. Les ouvertures que rien
 * d'unique ne protège (entrepôt, boutique, quarantaine) portent une clé
 * d'intention ; les autres butent sur ce qu'elles ont déjà créé (409).
 */
@Injectable({ providedIn: 'root' })
export class StockLocationsService {
  private readonly http = inject(HttpClient);

  async list(status: FolieShopListedStatus): Promise<readonly FolieShopStockLocationView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopStockLocationView[]>(BASE, { params: statusParams(status) }),
    );
  }

  async one(id: string): Promise<FolieShopStockLocationView> {
    return firstValueFrom(this.http.get<FolieShopStockLocationView>(locationPath(id)));
  }

  async openPhysical(
    payload: OpenFolieShopPhysicalLocationPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }

  async openQuarantine(
    payload: OpenFolieShopHostedLocationPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(`${BASE}/quarantine`, payload, intentOptions(intentKey)),
    );
  }

  async openOnline(payload: OpenFolieShopHostedLocationPayload): Promise<FolieShopCreatedView> {
    return firstValueFrom(this.http.post<FolieShopCreatedView>(`${BASE}/online`, payload));
  }

  async openTransit(payload: OpenFolieShopTransitPayload): Promise<FolieShopCreatedView> {
    return firstValueFrom(this.http.post<FolieShopCreatedView>(`${BASE}/transit`, payload));
  }

  async addBin(id: string, code: string): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(`${locationPath(id)}/bins`, {
        code,
      } satisfies AddFolieShopStockBinPayload),
    );
  }

  async archiveBin(id: string, binId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${locationPath(id)}/bins/${segment(binId)}/archive`, {}),
    );
  }

  async reopenBin(id: string, binId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${locationPath(id)}/bins/${segment(binId)}/reopen`, {}),
    );
  }

  async rename(id: string, name: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${locationPath(id)}/name`, {
        name,
      } satisfies RenameFolieShopStockLocationPayload),
    );
  }

  async reopen(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${locationPath(id)}/reopen`, {}));
  }

  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${locationPath(id)}/archive`, {}));
  }
}
