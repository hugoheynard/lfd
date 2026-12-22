import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { InvoiceCardLinkView, RevokeInvoiceCardLinkPayload } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

/**
 * **Le lien de paiement d'une facture à payer par carte** (plan
 * `plan-facture-payee-par-lien.md`, § 5.3) — `admin/accounting/invoices/:id/card-link`.
 * Transport pur : lire, révoquer avec un motif, rouvrir, rembourser le
 * trop-perçu. Les refus (409 nommés) remontent tels quels à l'écran.
 */
@Injectable({ providedIn: 'root' })
export class InvoiceCardLinkService {
  private readonly http = inject(HttpClient);

  async read(invoiceId: string): Promise<InvoiceCardLinkView> {
    return firstValueFrom(this.http.get<InvoiceCardLinkView>(this.base(invoiceId)));
  }

  async revoke(invoiceId: string, reason: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${this.base(invoiceId)}/revoke`, {
        reason,
      } satisfies RevokeInvoiceCardLinkPayload),
    );
  }

  async reopen(invoiceId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${this.base(invoiceId)}/reopen`, {}));
  }

  /** Une fois par intention : la clé rend la réponse d'origine à un double clic. */
  async refundOverpayment(invoiceId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${this.base(invoiceId)}/refund-overpayment`,
        {},
        intentOptions(intentKey),
      ),
    );
  }

  private base(invoiceId: string): string {
    return `${B2B_API_BASE}/admin/accounting/invoices/${encodeURIComponent(invoiceId)}/card-link`;
  }
}
