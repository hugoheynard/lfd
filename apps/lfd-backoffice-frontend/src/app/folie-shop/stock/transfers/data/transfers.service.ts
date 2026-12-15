import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  ChangeFolieShopTransferArrivalPayload,
  DraftFolieShopTransferPayload,
  FolieShopCreatedView,
  FolieShopPickingListView,
  FolieShopTransferPickPayload,
  FolieShopTransferScanPhase,
  FolieShopTransferStatus,
  FolieShopTransferSummaryView,
  FolieShopTransferView,
  ReceiveFolieShopTransferPayload,
  RecordFolieShopArrivalScansPayload,
  RecordFolieShopPickScansPayload,
  SetFolieShopTransferCountPayload,
  SetFolieShopTransferLinePayload,
  SetFolieShopTransferPicksPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom, type Observable } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/transfers`;

function transferPath(id: string): string {
  return `${BASE}/${segment(id)}`;
}

/**
 * **Les transferts** (`documentation/folie-shop/plan-stock.md`, § 5.7), sous
 * le droit `folie_shop_stock`. Les saisies posent une valeur, et une étape
 * déjà faite est refusée : seule la création porte une clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class TransfersService {
  private readonly http = inject(HttpClient);

  /** `open` : ni arrivés, ni annulés. */
  async list(
    status: 'open' | FolieShopTransferStatus,
  ): Promise<readonly FolieShopTransferSummaryView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopTransferSummaryView[]>(BASE, { params: { status } }),
    );
  }

  async one(id: string): Promise<FolieShopTransferView> {
    return firstValueFrom(this.http.get<FolieShopTransferView>(transferPath(id)));
  }

  async pickingList(id: string): Promise<FolieShopPickingListView> {
    return firstValueFrom(
      this.http.get<FolieShopPickingListView>(`${transferPath(id)}/picking-list`),
    );
  }

  async draft(
    payload: DraftFolieShopTransferPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }

  async setLine(id: string, sku: string, quantity: number): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${transferPath(id)}/lines/${segment(sku)}`, {
        quantity,
      } satisfies SetFolieShopTransferLinePayload),
    );
  }

  async removeLine(id: string, sku: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${transferPath(id)}/lines/${segment(sku)}`));
  }

  async changeArrival(id: string, expectedArrivalOn: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${transferPath(id)}/expected-arrival`, {
        expectedArrivalOn,
      } satisfies ChangeFolieShopTransferArrivalPayload),
    );
  }

  /** Réserve les pièces à l'origine. */
  async prepare(id: string): Promise<void> {
    await this.step(id, 'prepare');
  }

  /** Revient au brouillon, et relâche les réservations. */
  async reopen(id: string): Promise<void> {
    await this.step(id, 'reopen');
  }

  /** Définitif : les pièces passent au transit. */
  async ship(id: string): Promise<void> {
    await this.step(id, 'ship');
  }

  async cancel(id: string): Promise<void> {
    await this.step(id, 'cancel');
  }

  /** Définitif : le compté entre à la destination, le manquant est perdu. */
  async receive(id: string, payload: ReceiveFolieShopTransferPayload): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${transferPath(id)}/receive`, payload));
  }

  async setPicks(id: string, picks: readonly FolieShopTransferPickPayload[]): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${transferPath(id)}/picks`, {
        picks,
      } satisfies SetFolieShopTransferPicksPayload),
    );
  }

  async setCount(id: string, sku: string, counted: number): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${transferPath(id)}/counts/${segment(sku)}`, {
        counted,
      } satisfies SetFolieShopTransferCountPayload),
    );
  }

  /** Un flux, et non une promesse : la file annule un envoi resté sans réponse. */
  sendPickScans(id: string, payload: RecordFolieShopPickScansPayload): Observable<void> {
    return this.http.post<void>(`${transferPath(id)}/pick-scans`, payload);
  }

  sendArrivalScans(id: string, payload: RecordFolieShopArrivalScansPayload): Observable<void> {
    return this.http.post<void>(`${transferPath(id)}/arrival-scans`, payload);
  }

  async dismissScan(id: string, phase: FolieShopTransferScanPhase, scanId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${transferPath(id)}/scans/${segment(scanId)}/dismiss`,
        {},
        { params: { phase } },
      ),
    );
  }

  private async step(id: string, gesture: 'prepare' | 'reopen' | 'ship' | 'cancel'): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${transferPath(id)}/${gesture}`, {}));
  }
}
