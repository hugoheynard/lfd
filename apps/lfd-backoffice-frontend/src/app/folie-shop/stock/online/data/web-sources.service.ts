import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { FolieShopWebSourceSettings, FolieShopWebSourceView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/web-sources`;

/**
 * **Ce que chaque boutique ouvre à la vente en ligne** (`plan-stock.md`,
 * § 7.4), sous le droit `folie_shop_stock`. Le réglage pose un état : un renvoi
 * n'écrit rien de plus, donc aucune clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class WebSourcesService {
  private readonly http = inject(HttpClient);

  /** Chaque boutique en service, fermées au web comprises. */
  async list(): Promise<readonly FolieShopWebSourceView[]> {
    return firstValueFrom(this.http.get<readonly FolieShopWebSourceView[]>(BASE));
  }

  async configure(locationId: string, settings: FolieShopWebSourceSettings): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${BASE}/${segment(locationId)}`, settings));
  }
}
