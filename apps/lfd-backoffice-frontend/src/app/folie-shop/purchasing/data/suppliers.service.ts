import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  DeclareFolieShopSupplierPackPayload,
  FolieShopCreatedView,
  FolieShopListedStatus,
  FolieShopSupplierDetails,
  FolieShopSupplierPackView,
  FolieShopSupplierView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../shared/gesture-intents';
import { segment } from '../../data/folie-shop-api';
import { statusParams } from '../../data/reference-status';
import { PURCHASING_BASE } from './purchasing-api';

const SUPPLIERS = `${PURCHASING_BASE}/suppliers`;
const PACKS = `${PURCHASING_BASE}/supplier-packs`;

/**
 * **Les fournisseurs et leurs cartons** (`plan-stock.md`, § 4.1–4.2), sous le
 * droit `folie_shop_purchasing`. Un fournisseur archivé se rouvre ; un carton
 * archivé, non : l'API n'a pas ce geste (vérifié le 2026-12-15).
 */
@Injectable({ providedIn: 'root' })
export class SuppliersService {
  private readonly http = inject(HttpClient);

  async list(status: FolieShopListedStatus): Promise<readonly FolieShopSupplierView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopSupplierView[]>(SUPPLIERS, { params: statusParams(status) }),
    );
  }

  async one(id: string): Promise<FolieShopSupplierView> {
    return firstValueFrom(this.http.get<FolieShopSupplierView>(`${SUPPLIERS}/${segment(id)}`));
  }

  async declare(
    details: FolieShopSupplierDetails,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(SUPPLIERS, details, intentOptions(intentKey)),
    );
  }

  async change(id: string, details: FolieShopSupplierDetails): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${SUPPLIERS}/${segment(id)}`, details));
  }

  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${SUPPLIERS}/${segment(id)}/archive`, {}));
  }

  async restore(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${SUPPLIERS}/${segment(id)}/restore`, {}));
  }

  async packs(
    supplierId: string,
    status: FolieShopListedStatus,
  ): Promise<readonly FolieShopSupplierPackView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopSupplierPackView[]>(PACKS, {
        params: { ...statusParams(status), supplierId },
      }),
    );
  }

  async declarePack(
    payload: DeclareFolieShopSupplierPackPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(PACKS, payload, intentOptions(intentKey)),
    );
  }

  async archivePack(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${PACKS}/${segment(id)}/archive`, {}));
  }
}
