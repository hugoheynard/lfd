import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  DeclareFolieShopWriteOffPayload,
  FolieShopCreatedView,
  FolieShopWriteOffStatus,
  FolieShopWriteOffView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/write-offs`;

/** Les pertes d'un état, ou toutes. */
export type WriteOffFilter = 'all' | FolieShopWriteOffStatus;

/** **Les pertes** (`plan-stock.md`, § 5.8), sous le droit `folie_shop_stock` : des pièces, aucune valeur. */
@Injectable({ providedIn: 'root' })
export class WriteOffsService {
  private readonly http = inject(HttpClient);

  /** 200 au plus, les dernières déclarées d'abord. */
  async list(status: WriteOffFilter): Promise<readonly FolieShopWriteOffView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopWriteOffView[]>(BASE, { params: { status } }),
    );
  }

  async one(id: string): Promise<FolieShopWriteOffView> {
    return firstValueFrom(this.http.get<FolieShopWriteOffView>(`${BASE}/${segment(id)}`));
  }

  async declare(
    payload: DeclareFolieShopWriteOffPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }
}
