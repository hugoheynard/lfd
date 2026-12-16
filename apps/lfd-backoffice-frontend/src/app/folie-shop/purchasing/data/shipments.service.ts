import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  ChangeFolieShopExpectedArrivalPayload,
  ChangeFolieShopShipmentDestinationPayload,
  ChangeFolieShopShipmentDetailsPayload,
  FolieShopCreatedView,
  FolieShopPackingListPreviewView,
  FolieShopPackingListRequest,
  FolieShopShipmentSummaryView,
  FolieShopShipmentView,
  PlanFolieShopShipmentPayload,
  RecordFolieShopArrivalPayload,
  RecordFolieShopDeparturePayload,
  SetFolieShopShipmentLinePayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../shared/gesture-intents';
import { segment } from '../../data/folie-shop-api';
import { PURCHASING_BASE } from './purchasing-api';
import type { ShipmentFilter } from './shipment-words';

const SHIPMENTS = `${PURCHASING_BASE}/shipments`;

function shipmentPath(id: string): string {
  return `${SHIPMENTS}/${segment(id)}`;
}

function packingForm(file: File, request: FolieShopPackingListRequest): FormData {
  const form = new FormData();
  form.append('file', file);
  form.append('request', JSON.stringify(request));
  return form;
}

/**
 * **Les conteneurs** et leur liste de colisage (`plan-stock.md`, § 4.4,
 * § 4.4 bis), sous le droit `folie_shop_purchasing`. Les gestes posent un
 * état : seuls la création et l'import portent une clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class ShipmentsService {
  private readonly http = inject(HttpClient);

  async list(status: ShipmentFilter): Promise<readonly FolieShopShipmentSummaryView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopShipmentSummaryView[]>(SHIPMENTS, { params: { status } }),
    );
  }

  async one(id: string): Promise<FolieShopShipmentView> {
    return firstValueFrom(this.http.get<FolieShopShipmentView>(shipmentPath(id)));
  }

  async plan(
    payload: PlanFolieShopShipmentPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(SHIPMENTS, payload, intentOptions(intentKey)),
    );
  }

  async changeDetails(id: string, payload: ChangeFolieShopShipmentDetailsPayload): Promise<void> {
    await firstValueFrom(this.http.patch<void>(`${shipmentPath(id)}/details`, payload));
  }

  async changeDestination(id: string, destinationLocationId: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${shipmentPath(id)}/destination`, {
        destinationLocationId,
      } satisfies ChangeFolieShopShipmentDestinationPayload),
    );
  }

  async changeExpectedArrival(id: string, expectedArrivalOn: string): Promise<void> {
    await firstValueFrom(
      this.http.patch<void>(`${shipmentPath(id)}/expected-arrival`, {
        expectedArrivalOn,
      } satisfies ChangeFolieShopExpectedArrivalPayload),
    );
  }

  /** `pieces` : le total de l'article dans ce conteneur, pas ce qu'on y ajoute. */
  async setLine(id: string, orderItemId: string, pieces: number): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${shipmentPath(id)}/lines/${segment(orderItemId)}`, {
        pieces,
      } satisfies SetFolieShopShipmentLinePayload),
    );
  }

  async removeLine(id: string, orderItemId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${shipmentPath(id)}/lines/${segment(orderItemId)}/remove`, {}),
    );
  }

  async depart(id: string, departedOn: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${shipmentPath(id)}/depart`, {
        departedOn,
      } satisfies RecordFolieShopDeparturePayload),
    );
  }

  async arrive(id: string, arrivedOn: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${shipmentPath(id)}/arrive`, {
        arrivedOn,
      } satisfies RecordFolieShopArrivalPayload),
    );
  }

  async cancel(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${shipmentPath(id)}/cancel`, {}));
  }

  async declareLost(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${shipmentPath(id)}/lost`, {}));
  }

  /** Ce que donnerait l'import ; rien n'est écrit. */
  async previewPackingList(
    id: string,
    file: File,
    request: FolieShopPackingListRequest,
  ): Promise<FolieShopPackingListPreviewView> {
    return firstValueFrom(
      this.http.post<FolieShopPackingListPreviewView>(
        `${shipmentPath(id)}/packing-lists/preview`,
        packingForm(file, request),
      ),
    );
  }

  /** Confirme l'import ; le serveur relit le fichier. */
  async importPackingList(
    id: string,
    file: File,
    request: FolieShopPackingListRequest,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(
        `${shipmentPath(id)}/packing-lists`,
        packingForm(file, request),
        intentOptions(intentKey),
      ),
    );
  }

  async packingListFile(id: string, listId: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${shipmentPath(id)}/packing-lists/${segment(listId)}/file`, {
        responseType: 'blob',
      }),
    );
  }
}
