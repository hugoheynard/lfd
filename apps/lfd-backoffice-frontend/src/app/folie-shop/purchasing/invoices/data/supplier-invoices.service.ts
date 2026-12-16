import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  AcceptFolieShopInvoiceGapPayload,
  ChangeFolieShopSupplierInvoiceDetailsPayload,
  DraftFolieShopSupplierInvoicePayload,
  FolieShopCreatedView,
  FolieShopSupplierInvoiceStatus,
  FolieShopSupplierInvoiceSummaryView,
  FolieShopSupplierInvoiceView,
  ReverseFolieShopSupplierInvoicePayload,
  SetFolieShopSupplierInvoiceLinePayload,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { intentOptions } from '../../../../shared/gesture-intents';
import { segment } from '../../../data/folie-shop-api';
import { PURCHASING_BASE } from '../../data/purchasing-api';

const INVOICES = `${PURCHASING_BASE}/supplier-invoices`;

function invoicePath(id: string): string {
  return `${INVOICES}/${segment(id)}`;
}

function linePath(id: string, orderItemId: string): string {
  return `${invoicePath(id)}/lines/${segment(orderItemId)}`;
}

/**
 * **Les factures fournisseur** (`plan-stock.md`, § 4.7). Tout est sous le droit
 * `folie_shop_stock_value` : un écran ne l'appelle qu'après avoir lu ce droit.
 * Seule la création porte une clé d'intention : les autres gestes posent un état.
 */
@Injectable({ providedIn: 'root' })
export class SupplierInvoicesService {
  private readonly http = inject(HttpClient);

  async list(
    status: FolieShopSupplierInvoiceStatus,
  ): Promise<readonly FolieShopSupplierInvoiceSummaryView[]> {
    return firstValueFrom(
      this.http.get<readonly FolieShopSupplierInvoiceSummaryView[]>(INVOICES, {
        params: { status },
      }),
    );
  }

  async one(id: string): Promise<FolieShopSupplierInvoiceView> {
    return firstValueFrom(this.http.get<FolieShopSupplierInvoiceView>(invoicePath(id)));
  }

  async draft(
    payload: DraftFolieShopSupplierInvoicePayload,
    intentKey: string,
  ): Promise<FolieShopCreatedView> {
    return firstValueFrom(
      this.http.post<FolieShopCreatedView>(INVOICES, payload, intentOptions(intentKey)),
    );
  }

  async changeDetails(
    id: string,
    payload: ChangeFolieShopSupplierInvoiceDetailsPayload,
  ): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${invoicePath(id)}/details`, payload));
  }

  async setLine(
    id: string,
    orderItemId: string,
    payload: SetFolieShopSupplierInvoiceLinePayload,
  ): Promise<void> {
    await firstValueFrom(this.http.put<void>(linePath(id, orderItemId), payload));
  }

  async removeLine(id: string, orderItemId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${linePath(id, orderItemId)}/remove`, {}));
  }

  async acceptGap(
    id: string,
    orderItemId: string,
    payload: AcceptFolieShopInvoiceGapPayload,
  ): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${linePath(id, orderItemId)}/accepted-gap`, payload));
  }

  async validate(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${invoicePath(id)}/validate`, {}));
  }

  async reverse(id: string, reason: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${invoicePath(id)}/reverse`, {
        reason,
      } satisfies ReverseFolieShopSupplierInvoicePayload),
    );
  }

  /** Abandonne le brouillon. */
  async cancel(id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${invoicePath(id)}/cancel`, {}));
  }
}
