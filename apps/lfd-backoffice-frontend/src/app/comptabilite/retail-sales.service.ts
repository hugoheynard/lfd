import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  RetailSaleRetryView,
  RetailSalesStateView,
  SetRetailSalesStartPayload,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const BASE = `${B2B_API_BASE}/admin/accounting`;

/**
 * Les **ventes aux particuliers** : lire et « Réessayer » relèvent de
 * `b2b_accounting`, la date de départ de `company_finance:write`.
 */
@Injectable({ providedIn: 'root' })
export class RetailSalesService {
  private readonly http = inject(HttpClient);

  /** Où en est chaque société, et les ventes à reprendre. */
  state(): Promise<RetailSalesStateView> {
    return firstValueFrom(this.http.get<RetailSalesStateView>(`${BASE}/retail-sales`));
  }

  /** Pose la date de départ (`AAAA-MM-JJ`), ou la retire (`null`). */
  async setStart(legalEntityId: string, startsOn: string | null, intentKey: string): Promise<void> {
    const payload: SetRetailSalesStartPayload = { startsOn };
    await firstValueFrom(
      this.http.put<void>(
        `${BASE}/legal-entities/${encodeURIComponent(legalEntityId)}/retail-sales-start`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Rejuge une commande : l'issue dit si sa vente est enregistrée. */
  retry(orderId: string, intentKey: string): Promise<RetailSaleRetryView> {
    return firstValueFrom(
      this.http.post<RetailSaleRetryView>(
        `${BASE}/retail-sales/${encodeURIComponent(orderId)}/retry`,
        {},
        intentOptions(intentKey),
      ),
    );
  }
}
