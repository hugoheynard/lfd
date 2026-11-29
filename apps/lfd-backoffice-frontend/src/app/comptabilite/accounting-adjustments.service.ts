import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  CreatedIdResponse,
  FlowRateView,
  OpenStopsView,
  RecordHandoverAdjustmentPayload,
  ResolveStopAdjustmentPayload,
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

  /**
   * `GET …/open-stops?page=&pageSize=` — les arrêts restés ouverts des
   * tournées parties, une page à la fois (plafond `OPEN_STOPS_MAX_PAGE_SIZE`).
   */
  async openStops(page: number, pageSize: number): Promise<OpenStopsView> {
    const params = new HttpParams().set('page', page).set('pageSize', pageSize);
    return firstValueFrom(
      this.http.get<OpenStopsView>(`${ADJUSTMENTS_URL}/open-stops`, { params }),
    );
  }

  /**
   * `GET …/flow-rate?from=&to=` — le taux de commandes passées par le flux
   * sur `[from, to[` (jours de Paris), son détail et la courbe des douze
   * dernières semaines. 400 sur une période inversée ou de plus de
   * `FLOW_RATE_MAX_DAYS` jours.
   */
  async flowRate(from: string, to: string): Promise<FlowRateView> {
    const params = new HttpParams().set('from', from).set('to', to);
    return firstValueFrom(this.http.get<FlowRateView>(`${ADJUSTMENTS_URL}/flow-rate`, { params }));
  }

  /**
   * `POST …/stops/:stopId` — « Constater l'arrêt », une fois par intention.
   * 404 sur un arrêt inconnu ; 409 rédigé pour le personnel (arrêt déjà clos,
   * issue qui ne dit pas vrai de la commande…), 400 sur un motif ou une heure
   * hors bornes.
   */
  async resolveStop(
    stopId: string,
    payload: ResolveStopAdjustmentPayload,
    intentKey: string,
  ): Promise<CreatedIdResponse> {
    return firstValueFrom(
      this.http.post<CreatedIdResponse>(
        `${ADJUSTMENTS_URL}/stops/${encodeURIComponent(stopId)}`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }
}
