import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  EstablishRetailInvoicePayload,
  RetailInvoiceCreatedView,
  RetailInvoiceDeskView,
} from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

const ORDERS = `${B2B_API_BASE}/admin/accounting/orders`;

/**
 * La **facture d'une commande de particulier**, établie à sa demande
 * (`b2b_accounting`). Transport pur : chaque refus est celui du serveur. Son PDF
 * est celui de toute facture (`IssuedInvoicesService.document`).
 */
@Injectable({ providedIn: 'root' })
export class RetailInvoiceService {
  private readonly http = inject(HttpClient);

  /** Peut-on l'établir, avec quoi la préremplir, ou la facture déjà émise. */
  desk(orderId: string): Promise<RetailInvoiceDeskView> {
    return firstValueFrom(
      this.http.get<RetailInvoiceDeskView>(
        `${ORDERS}/${encodeURIComponent(orderId)}/retail-invoice`,
      ),
    );
  }

  /** « Établir la facture ». Par intention : un double clic n'en émet qu'une. */
  async establish(
    orderId: string,
    payload: EstablishRetailInvoicePayload,
    intentKey: string,
  ): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<RetailInvoiceCreatedView>(
        `${ORDERS}/${encodeURIComponent(orderId)}/retail-invoice`,
        payload,
        intentOptions(intentKey),
      ),
    );
    return created.id;
  }

  /** « Envoyer » : l'e-mail retenu part, une fois. */
  async sendNotice(orderId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${ORDERS}/${encodeURIComponent(orderId)}/retail-invoice/notice`,
        null,
        intentOptions(intentKey),
      ),
    );
  }
}
