import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  ClassifyManualInvoicePayload,
  ManualInvoicingCreatedView,
  CreditManualInvoicePayload,
  IssueManualInvoicePayload,
  ManualInvoiceCalculationView,
  ManualInvoiceDetailView,
  ManualInvoicesQuery,
  ManualInvoicesView,
  ManualOnAccountTermsView,
  OneOffBuyersView,
  PreviewManualInvoicePayload,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../../api/api-config';
import { intentOptions } from '../../shared/gesture-intents';

const URL = `${B2B_API_BASE}/admin/accounting/manual-invoices`;

/**
 * **Les factures libres** (`plan-facture-libre.md`, § 2.12 septies) :
 * lire, calculer une saisie, émettre, émettre un avoir, envoyer l'e-mail
 * retenu, télécharger un PDF, et chercher un acheteur ponctuel déjà saisi. Transport pur : chaque refus est celui du
 * serveur, qui le nomme.
 */
@Injectable({ providedIn: 'root' })
export class ManualInvoicesService {
  private readonly http = inject(HttpClient);

  /** `GET` — les filtres absents ne partent pas. */
  async list(filters: ManualInvoicesQuery): Promise<ManualInvoicesView> {
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(filters)) {
      if (typeof value === 'string' && value !== '') {
        params[key] = value;
      }
    }
    return firstValueFrom(this.http.get<ManualInvoicesView>(URL, { params }));
  }

  /** Ce que « Au compte » fera pour ce client : son moyen, la date, ou le refus. */
  async onAccountTerms(
    legalEntityId: string,
    companyId: string,
  ): Promise<ManualOnAccountTermsView> {
    return firstValueFrom(
      this.http.get<ManualOnAccountTermsView>(`${URL}/on-account-terms`, {
        params: { legalEntityId, companyId },
      }),
    );
  }

  async one(invoiceId: string): Promise<ManualInvoiceDetailView> {
    return firstValueFrom(
      this.http.get<ManualInvoiceDetailView>(`${URL}/${encodeURIComponent(invoiceId)}`),
    );
  }

  /** Le calcul de la saisie, par l'arithmétique qui facturera ; n'écrit rien. */
  async preview(payload: PreviewManualInvoicePayload): Promise<ManualInvoiceCalculationView> {
    return firstValueFrom(this.http.post<ManualInvoiceCalculationView>(`${URL}/preview`, payload));
  }

  /** Émet la facture et rend son identifiant. Par intention : un double clic n'en émet qu'une. */
  async issue(payload: IssueManualInvoicePayload, intentKey: string): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<ManualInvoicingCreatedView>(URL, payload, intentOptions(intentKey)),
    );
    return created.id;
  }

  /** Émet l'avoir d'une facture libre et rend son identifiant. */
  async credit(
    invoiceId: string,
    payload: CreditManualInvoicePayload,
    intentKey: string,
  ): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<ManualInvoicingCreatedView>(
        `${URL}/${encodeURIComponent(invoiceId)}/credit-notes`,
        payload,
        intentOptions(intentKey),
      ),
    );
    return created.id;
  }

  /** Range la facture et ses avoirs sous une activité, ou les tient hors circuits. */
  async classify(invoiceId: string, activityId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${URL}/${encodeURIComponent(invoiceId)}/activity`,
        { activityId } satisfies ClassifyManualInvoicePayload,
        intentOptions(intentKey),
      ),
    );
  }

  /** « Envoyer la facture » : l'e-mail retenu part. Par intention : un double clic ne l'envoie qu'une fois. */
  async sendNotice(invoiceId: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        `${URL}/${encodeURIComponent(invoiceId)}/notice`,
        null,
        intentOptions(intentKey),
      ),
    );
  }

  /** Le PDF d'une facture libre ou d'un de ses avoirs, sous le droit des factures libres. */
  async document(invoiceId: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${URL}/${encodeURIComponent(invoiceId)}/pdf`, { responseType: 'blob' }),
    );
  }

  /** Les acheteurs ponctuels dont le nom contient `q`, dans une entité si elle est donnée. */
  async searchOneOffBuyers(q: string, legalEntityId: string | null): Promise<OneOffBuyersView> {
    const params: Record<string, string> = { q };
    if (legalEntityId !== null) {
      params['legalEntityId'] = legalEntityId;
    }
    return firstValueFrom(
      this.http.get<OneOffBuyersView>(`${B2B_API_BASE}/admin/accounting/one-off-buyers`, {
        params,
      }),
    );
  }
}
