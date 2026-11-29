import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  CreatedIdResponse,
  RecordHandoverAdjustmentPayload,
  UnconfirmedDeliveriesView,
} from '@lfd/contracts';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const ADJUSTMENTS_URL = `${B2B_API_BASE}/admin/accounting/adjustments`;

/**
 * **Les rattrapages de la comptabilité** (plan
 * `documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 19 et § 21). Lire : `b2b_accounting_adjustments:read` ; enregistrer un
 * geste oublié : `b2b_accounting_adjustments:write`.
 */
@Injectable({ providedIn: 'root' })
export class AccountingAdjustmentsService {
  private readonly http = inject(HttpClient);

  /** `GET …/unconfirmed-deliveries` — les bons servis que personne n'a constatés. */
  async unconfirmedDeliveries(): Promise<UnconfirmedDeliveriesView> {
    return firstValueFrom(
      this.http.get<UnconfirmedDeliveriesView>(`${ADJUSTMENTS_URL}/unconfirmed-deliveries`),
    );
  }

  /**
   * `POST …/orders/:orderId/handover` — « Enregistrer le retrait », une fois
   * par intention. 409 rédigé pour le personnel (déjà retirée, annulée, en
   * livraison…), 400 sur un motif ou une heure hors bornes.
   */
  async recordHandover(
    orderId: string,
    payload: RecordHandoverAdjustmentPayload,
    intentKey: string,
  ): Promise<CreatedIdResponse> {
    return firstValueFrom(
      this.http.post<CreatedIdResponse>(
        `${ADJUSTMENTS_URL}/orders/${encodeURIComponent(orderId)}/handover`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }
}
