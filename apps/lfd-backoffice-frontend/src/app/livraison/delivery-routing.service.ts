import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  ApplyDeliveryProposalPayload,
  DeliveryPlacementSuggestionsView,
  DeliveryProposalMode,
  DeliveryRoundProposalView,
  DeliveryRoutingSettingsPayload,
  DeliveryRoutingSettingsView,
  DeliverySimulationPayload,
  DeliverySimulationView,
  DeliveryRoundTimingView,
  TimeDeliveryRoundsPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';

const ROUNDS = `${B2B_API_BASE}/admin/delivery/rounds`;
const SETTINGS = `${B2B_API_BASE}/admin/delivery/routing-settings`;
const SIMULATOR = `${B2B_API_BASE}/admin/delivery/simulator`;

/** Ce qu'on demande au calculateur. `vehicleIds: null` : ceux qui roulent ce jour-là. */
export interface ProposalRequest {
  readonly day: string;
  readonly vehicleIds: readonly string[] | null;
  readonly recomposeAll: boolean;
  /** `null` : le mode par défaut des réglages. */
  readonly mode: DeliveryProposalMode | null;
}

/**
 * **Le calculateur de tournée** (`plan-preparation-de-tournee.md`, lot 7) :
 * situer et appliquer sous `delivery_rounds:write`, proposer sous
 * `delivery_rounds:read`, ses réglages sous `delivery_settings`.
 *
 * Aucun état, aucun nouvel essai : « reproposez » remonte tel quel.
 */
@Injectable({ providedIn: 'root' })
export class DeliveryRoutingService {
  private readonly http = inject(HttpClient);

  async locate(day: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${ROUNDS}/locate`, null, { params: new HttpParams().set('day', day) }),
    );
  }

  propose(request: ProposalRequest): Promise<DeliveryRoundProposalView> {
    let params = new HttpParams()
      .set('day', request.day)
      .set('recomposeAll', String(request.recomposeAll));
    if (request.mode !== null) {
      params = params.set('mode', request.mode);
    }
    if (request.vehicleIds !== null) {
      params = params.set('vehicles', request.vehicleIds.join(','));
    }
    return firstValueFrom(
      this.http.get<DeliveryRoundProposalView>(`${ROUNDS}/proposal`, { params }),
    );
  }

  /**
   * Les places suggérées du jour (CA7) : une par commande à répartir, quand
   * le jour a des tournées enregistrées. Une lecture, sous
   * `delivery_rounds:read` ; « Placer ici » est l'affectation, avec son rang.
   */
  suggestions(day: string): Promise<DeliveryPlacementSuggestionsView> {
    return firstValueFrom(
      this.http.get<DeliveryPlacementSuggestionsView>(`${ROUNDS}/suggested-slots`, {
        params: new HttpParams().set('day', day),
      }),
    );
  }

  async apply(payload: ApplyDeliveryProposalPayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${ROUNDS}/proposal`, payload));
  }

  /**
   * Chronométrer une composition éditée à la main (lot 10 bis, L10b-C2) : un
   * POST parce que la composition est un corps, mais une LECTURE — rien n'est
   * écrit, sous `delivery_rounds:read`. Sans calcul routier, le serveur refuse
   * (L10b-C5) : son message s'affiche tel quel.
   */
  time(payload: TimeDeliveryRoundsPayload): Promise<DeliveryRoundTimingView> {
    return firstValueFrom(
      this.http.post<DeliveryRoundTimingView>(`${ROUNDS}/proposal/time`, payload),
    );
  }

  settings(): Promise<DeliveryRoutingSettingsView> {
    return firstValueFrom(this.http.get<DeliveryRoutingSettingsView>(SETTINGS));
  }

  async saveSettings(payload: DeliveryRoutingSettingsPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(SETTINGS, payload));
  }

  /**
   * Le simulateur (lot 9, L9-C1) : un POST parce que le scénario est un
   * corps, mais une LECTURE — rien n'est écrit, sous `delivery_rounds:read`.
   */
  simulate(payload: DeliverySimulationPayload): Promise<DeliverySimulationView> {
    return firstValueFrom(this.http.post<DeliverySimulationView>(SIMULATOR, payload));
  }
}
