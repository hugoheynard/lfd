import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  BinTypePayload,
  PurchaseBinCandidatePayload,
  PurchaseBinCandidatesView,
  PurchaseTablePayload,
  PurchaseTableView,
  PurchaseVehicleCandidatePayload,
  PurchaseVehicleCandidatesView,
  VehiclePayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const LIBRARY = `${B2B_API_BASE}/admin/delivery/library`;
const VEHICLES = `${LIBRARY}/vehicles`;
const BINS = `${LIBRARY}/bins`;
const TABLE = `${B2B_API_BASE}/admin/delivery/purchase-assistant/table`;

/**
 * **La bibliothèque d'achat et son tableau croisé**
 * (`documentation/livraisons/chargement/plan-bibliotheque-d-achat.md`, B-D1 et B-D4).
 * Lecture et tableau sous `delivery_rounds:read`, écriture sous
 * `delivery_rounds:write` (B-D6).
 *
 * Aucun état, et les refus du serveur remontent tels quels : c'est le domaine
 * qui tient les bornes, et sa phrase est celle que l'écran montre.
 */
@Injectable({ providedIn: 'root' })
export class PurchaseLibraryService {
  private readonly http = inject(HttpClient);

  vehicleCandidates(includeArchived: boolean): Promise<PurchaseVehicleCandidatesView> {
    return firstValueFrom(
      this.http.get<PurchaseVehicleCandidatesView>(VEHICLES, { params: archives(includeArchived) }),
    );
  }

  async addVehicleCandidate(payload: PurchaseVehicleCandidatePayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(VEHICLES, payload));
  }

  async updateVehicleCandidate(
    id: string,
    payload: PurchaseVehicleCandidatePayload,
  ): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${VEHICLES}/${encodeURIComponent(id)}`, payload));
  }

  async archiveVehicleCandidate(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${VEHICLES}/${encodeURIComponent(id)}/archive`, {}));
  }

  async reactivateVehicleCandidate(id: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${VEHICLES}/${encodeURIComponent(id)}/reactivate`, {}),
    );
  }

  /**
   * « Ajouter à la flotte » (B-D2) : la fiche COMPLÈTE du véhicule réel. Exige
   * aussi `delivery_settings:write` (B-D6).
   */
  async addVehicleToFleet(id: string, payload: VehiclePayload, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${VEHICLES}/${encodeURIComponent(id)}/add-to-fleet`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  binCandidates(includeArchived: boolean): Promise<PurchaseBinCandidatesView> {
    return firstValueFrom(
      this.http.get<PurchaseBinCandidatesView>(BINS, { params: archives(includeArchived) }),
    );
  }

  async addBinCandidate(payload: PurchaseBinCandidatePayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(BINS, payload));
  }

  async updateBinCandidate(id: string, payload: PurchaseBinCandidatePayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${BINS}/${encodeURIComponent(id)}`, payload));
  }

  async archiveBinCandidate(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${BINS}/${encodeURIComponent(id)}/archive`, {}));
  }

  async reactivateBinCandidate(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${BINS}/${encodeURIComponent(id)}/reactivate`, {}));
  }

  /**
   * « Mettre en service » (B-D2) : la fiche COMPLÈTE du type de bac réel. Exige
   * aussi `delivery_settings:write` (B-D6).
   */
  async putBinIntoService(id: string, payload: BinTypePayload, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${BINS}/${encodeURIComponent(id)}/put-into-service`,
        payload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Un POST parce que la sélection est un corps, mais une LECTURE : rien n'est écrit. */
  table(payload: PurchaseTablePayload): Promise<PurchaseTableView> {
    return firstValueFrom(this.http.post<PurchaseTableView>(TABLE, payload));
  }
}

/** `?archives=inclure`, ou rien : sans, la liste n'a que les candidats en cours. */
function archives(include: boolean): Record<string, string> {
  return include ? { archives: 'inclure' } : {};
}
