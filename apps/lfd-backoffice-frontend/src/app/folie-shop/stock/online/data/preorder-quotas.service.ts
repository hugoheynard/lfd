import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieShopPreorderQuotaView,
  SetFolieShopPreorderCapPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/preorder-quotas`;

function quotaPath(locationId: string, sku: string): string {
  return `${BASE}/${segment(locationId)}/${segment(sku)}`;
}

/**
 * **Les contingents de précommande** (`plan-stock.md`, § 7.2), sous le droit
 * `folie_shop_stock`. Les deux gestes posent un état : aucune clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class PreorderQuotasService {
  private readonly http = inject(HttpClient);

  /** Les ouverts seulement. */
  async list(): Promise<readonly FolieShopPreorderQuotaView[]> {
    return firstValueFrom(this.http.get<readonly FolieShopPreorderQuotaView[]>(BASE));
  }

  /** Ouvre, relève ou baisse ; `cap` comprend les pièces déjà précommandées. */
  async setCap(locationId: string, sku: string, cap: number): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(quotaPath(locationId, sku), {
        cap,
      } satisfies SetFolieShopPreorderCapPayload),
    );
  }

  /** Les précommandes déjà posées restent à servir. */
  async close(locationId: string, sku: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${quotaPath(locationId, sku)}/close`, {}));
  }
}
