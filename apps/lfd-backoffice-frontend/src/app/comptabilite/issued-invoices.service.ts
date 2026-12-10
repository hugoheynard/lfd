import { intentOptions } from '../shared/gesture-intents';
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type { IssuedInvoiceView, IssuedInvoicesView, OrderInvoicesView } from '@lfd/contracts';
import type {
  DeclareInvoicePaymentPayload,
  InvoicePaymentDeclarationState,
  InvoiceRecapView,
  RecordInvoiceDownloadsPayload,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';
import { attachmentFileName } from '../shared/download/content-disposition';
import type { NamedBlob } from './comptabilite-dashboard.service';

/**
 * Les **factures émises** (plan `documentation/comptabilite/facturation/facture-emise.md`) : celles d'une société pour l'onglet « Facturation » de sa fiche, et
 * une pièce pour la comptabilité. Une relecture : une pièce émise ne change
 * plus.
 */
@Injectable({ providedIn: 'root' })
export class IssuedInvoicesService {
  private readonly http = inject(HttpClient);

  async ofCompany(companyId: string): Promise<IssuedInvoicesView> {
    return firstValueFrom(
      this.http.get<IssuedInvoicesView>(
        `${B2B_API_BASE}/admin/companies/${encodeURIComponent(companyId)}/invoices`,
      ),
    );
  }

  /**
   * `GET admin/accounting/orders/:id/invoices` — la facture et les avoirs qui
   * portent une commande (lot E5c), pour sa fiche.
   */
  async ofOrder(orderId: string): Promise<OrderInvoicesView> {
    return firstValueFrom(
      this.http.get<OrderInvoicesView>(
        `${B2B_API_BASE}/admin/accounting/orders/${encodeURIComponent(orderId)}/invoices`,
      ),
    );
  }

  /** `GET admin/accounting/invoice-recap?month=AAAA-MM` — les pièces émises du mois, toutes sociétés. */
  async recap(month: string): Promise<InvoiceRecapView> {
    return firstValueFrom(
      this.http.get<InvoiceRecapView>(`${B2B_API_BASE}/admin/accounting/invoice-recap`, {
        params: { month },
      }),
    );
  }

  /** `GET admin/accounting/invoice-recap/archive` — le zip `factures-AAMM.zip` des pièces cochées. */
  async recapArchive(month: string, invoiceIds: readonly string[]): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${B2B_API_BASE}/admin/accounting/invoice-recap/archive`, {
        params: { month, ids: invoiceIds.join(',') },
        responseType: 'blob',
      }),
    );
  }

  /**
   * `GET admin/accounting/ledger-export?entity&month` — l'export comptable VE3
   * du mois d'une entité émettrice, nommé par le serveur (`VE3-AAAA-MM.csv`).
   * Un refus (taux inconnu, entité inconnue) arrive en `Blob` : le lire avec
   * `blobRefusalMessage`.
   */
  async ledgerExport(entityId: string, month: string): Promise<NamedBlob> {
    const response = await firstValueFrom(
      this.http.get(`${B2B_API_BASE}/admin/accounting/ledger-export`, {
        params: { entity: entityId, month },
        responseType: 'blob',
        observe: 'response',
      }),
    );
    if (response.body === null) {
      throw new Error('Le fichier est arrivé sans contenu.');
    }
    return {
      blob: response.body,
      fileName: attachmentFileName(response.headers.get('Content-Disposition')),
    };
  }

  /** `POST admin/accounting/invoice-downloads` — « j'ai téléchargé ces PDF », une fois par intention. */
  async recordDownloads(invoiceIds: readonly string[], intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${B2B_API_BASE}/admin/accounting/invoice-downloads`,
        { invoiceIds: [...invoiceIds] } satisfies RecordInvoiceDownloadsPayload,
        intentOptions(intentKey),
      ),
    );
  }

  /** `POST admin/accounting/invoices/:id/payment-declarations` — un geste « impayée / payée ». */
  async declarePayment(
    invoiceId: string,
    state: InvoicePaymentDeclarationState,
    intentKey: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${B2B_API_BASE}/admin/accounting/invoices/${encodeURIComponent(invoiceId)}/payment-declarations`,
        { state } satisfies DeclareInvoicePaymentPayload,
        intentOptions(intentKey),
      ),
    );
  }

  async one(invoiceId: string): Promise<IssuedInvoiceView> {
    return firstValueFrom(
      this.http.get<IssuedInvoiceView>(
        `${B2B_API_BASE}/admin/accounting/invoices/${encodeURIComponent(invoiceId)}`,
      ),
    );
  }

  /**
   * `GET admin/accounting/invoices/:id/pdf` — le PDF/A-3 Factur-X rangé
   * (E3b). 404 tant que le rendu n'est pas fait.
   */
  async document(invoiceId: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(
        `${B2B_API_BASE}/admin/accounting/invoices/${encodeURIComponent(invoiceId)}/pdf`,
        { responseType: 'blob' },
      ),
    );
  }

  /**
   * `POST admin/accounting/invoices/:id/resend-notice` — renvoie l'e-mail
   * « Votre facture » (E6, suite (b)), `b2b_accounting:write`. 409 nommé si
   * personne n'est joignable ou si le fournisseur refuse.
   */
  async resendNotice(invoiceId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${B2B_API_BASE}/admin/accounting/invoices/${encodeURIComponent(invoiceId)}/resend-notice`,
        {},
        intentOptions(intentKey),
      ),
    );
  }
}
