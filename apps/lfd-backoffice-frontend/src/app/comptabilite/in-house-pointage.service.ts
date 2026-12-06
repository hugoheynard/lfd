import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type { InHousePointageView, PointInHouseOrdersPayload } from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const IN_HOUSE_URL = `${B2B_API_BASE}/admin/accounting/adjustments/in-house`;

/**
 * **Le pointage des commandes d'un restaurant** (voir
 * `documentation/comptabilite/facturation/commandes-a-zero-et-offertes.md`,
 * § 8) — à part du pointage par clôture : un restaurant n'a pas de clôture
 * de facturation. Lire : `b2b_accounting_adjustments:read` ; pointer :
 * `:write`. Dépointer passe par la route commune
 * (`AccountingAdjustmentsService.retractPointage`).
 */
@Injectable({ providedIn: 'root' })
export class InHousePointageService {
  private readonly http = inject(HttpClient);

  /** `GET …/in-house?month=AAAA-MM` — les restaurants du mois et leurs commandes. */
  async month(month: string): Promise<InHousePointageView> {
    const params = new HttpParams().set('month', month);
    return firstValueFrom(this.http.get<InHousePointageView>(IN_HOUSE_URL, { params }));
  }

  /**
   * `POST …/in-house/:month/restaurants/:companyId/pointage` — « Pointer »,
   * une fois par intention. 409 rédigé : chaque commande fautive est nommée.
   */
  async point(
    month: string,
    restaurantCompanyId: string,
    payload: PointInHouseOrdersPayload,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${IN_HOUSE_URL}/${encodeURIComponent(month)}/restaurants/${encodeURIComponent(restaurantCompanyId)}/pointage`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }
}
