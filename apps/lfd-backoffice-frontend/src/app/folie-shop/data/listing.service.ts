import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { FOLIE_SHOP_ADMIN_BASE } from './folie-shop-api';

/**
 * **L'entretien de la vitrine filtrée** — `POST /folie-shop/admin/listing/rebuild`
 * (`documentation/folie-shop/plan-catalogue.md`, § 6.3). Idempotente : la
 * relancer réécrit les mêmes lignes. L'API répond 204, sans compte ni message.
 */
@Injectable({ providedIn: 'root' })
export class ListingService {
  private readonly http = inject(HttpClient);

  async rebuild(): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${FOLIE_SHOP_ADMIN_BASE}/listing/rebuild`, {}));
  }
}
