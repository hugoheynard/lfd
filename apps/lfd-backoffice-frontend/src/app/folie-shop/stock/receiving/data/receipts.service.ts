import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AttachFolieShopItemPayload,
  FolieShopAttachableItemView,
  FolieShopAwaitedShipmentView,
  FolieShopCreatedView,
  FolieShopReceiptStatus,
  FolieShopReceiptSummaryView,
  FolieShopReceiptView,
  OpenFolieShopReceiptPayload,
  RecordFolieShopReceiptScansPayload,
  SetFolieShopReceiptCountPayload,
  SetFolieShopReceivingBinPayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom, type Observable } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { FOLIE_SHOP_ADMIN_BASE, segment } from '../../../data/folie-shop-api';

const BASE = `${FOLIE_SHOP_ADMIN_BASE}/stock/receipts`;

function receiptPath(id: string): string {
  return `${BASE}/${segment(id)}`;
}

function unexpectedPath(id: string, sku: string): string {
  return `${receiptPath(id)}/unexpected/${segment(sku)}`;
}

/**
 * **Les réceptions** (`documentation/folie-shop/plan-stock.md`, § 5.6), sous
 * le droit `folie_shop_stock`. Les gestes posent une valeur, donc se
 * renvoient sans risque ; seule l'ouverture porte une clé d'intention.
 */
@Injectable({ providedIn: 'root' })
export class ReceiptsService {
  private readonly http = inject(HttpClient);

  /** Les conteneurs arrivés dont la réception n'est pas ouverte. */
  async awaited(): Promise<readonly FolieShopAwaitedShipmentView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopAwaitedShipmentView[]>(`${BASE}/awaited`),
    );
  }

  async list(status: FolieShopReceiptStatus): Promise<readonly FolieShopReceiptSummaryView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopReceiptSummaryView[]>(BASE, { params: { status } }),
    );
  }

  async one(id: string): Promise<FolieShopReceiptView> {
    return firstValueFrom(this.http.get<FolieShopReceiptView>(receiptPath(id)));
  }

  async open(
    payload: OpenFolieShopReceiptPayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(BASE, payload, intentOptions(intentKey)),
    );
  }

  async changeBin(id: string, binId: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${receiptPath(id)}/bin`, {
        binId,
      } satisfies SetFolieShopReceivingBinPayload),
    );
  }

  /** Un flux, et non une promesse : la file annule un envoi resté sans réponse. */
  sendScans(id: string, payload: RecordFolieShopReceiptScansPayload): Observable<void> {
    return this.http.post<void>(`${receiptPath(id)}/scans`, payload);
  }

  async dismissScan(id: string, scanId: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${receiptPath(id)}/scans/${segment(scanId)}/dismiss`, {}),
    );
  }

  async setCount(id: string, sku: string, payload: SetFolieShopReceiptCountPayload): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${receiptPath(id)}/counts/${segment(sku)}`, payload));
  }

  /** Les commandes auxquelles rattacher une pièce que le conteneur n'annonçait pas. */
  async attachable(id: string, sku: string): Promise<readonly FolieShopAttachableItemView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopAttachableItemView[]>(
        `${unexpectedPath(id, sku)}/order-items`,
      ),
    );
  }

  async attach(id: string, sku: string, orderItemId: string): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(`${unexpectedPath(id, sku)}/order-item`, {
        orderItemId,
      } satisfies AttachFolieShopItemPayload),
    );
  }

  async declareOffOrder(id: string, sku: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${unexpectedPath(id, sku)}/off-order`, {}));
  }

  /** Définitif : les pièces entrent au stock. */
  async validate(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${receiptPath(id)}/validate`, {}));
  }
}
