import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  ConstituteBatchesPayload,
  RejectBatchByBankPayload,
  SettleOrderOtherwisePayload,
  CollectionCycleView,
  CollectionPreviewView,
  ConstitutedBatchesView,
} from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../api/api-config';
import { attachmentFileName } from '../shared/download/content-disposition';
import type { NamedBlob } from '../shared/download/named-blob';
import { intentOptions } from '../shared/gesture-intents';

/**
 * Les **lots de prélèvement figés** — l'écran « Prélèvement du mois » (plan
 * `documentation/comptabilite/prelevement/lot-de-prelevement-fige.md`).
 *
 * Les gestes demandent `b2b_accounting:write` ; le serveur refuse de toute
 * façon, et ses refus nomment le cas (société sans mandat, mandat révoqué…).
 */
@Injectable({ providedIn: 'root' })
export class CollectionBatchesService {
  private readonly http = inject(HttpClient);
  private readonly base = `${B2B_API_BASE}/admin/accounting/collection`;

  async cycle(legalEntityId: string): Promise<CollectionCycleView> {
    return firstValueFrom(
      this.http.get<CollectionCycleView>(`${this.base}/cycle`, { params: { legalEntityId } }),
    );
  }

  /** L'aperçu du mois qui court, calculé comme le lot — rien n'est écrit (PA4). */
  async preview(legalEntityId: string): Promise<CollectionPreviewView> {
    return firstValueFrom(
      this.http.get<CollectionPreviewView>(`${this.base}/preview`, { params: { legalEntityId } }),
    );
  }

  /** Une fois par intention : la même clé rend les mêmes lots. */
  async constitute(legalEntityId: string, intentKey: string): Promise<ConstitutedBatchesView> {
    return firstValueFrom(
      this.http.post<ConstitutedBatchesView>(
        `${this.base}/batches`,
        { legalEntityId } satisfies ConstituteBatchesPayload,
        intentOptions(intentKey),
      ),
    );
  }

  async cancel(batchId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${this.base}/batches/${batchId}/cancel`, {}));
  }

  async deposit(batchId: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${this.base}/batches/${batchId}/deposit`, {}));
  }

  /** « La banque a rejeté ce fichier » : l'attestation cochée, le motif de l'accusé PSR1. */
  async rejectedByBank(batchId: string, reason: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${this.base}/batches/${batchId}/rejected-by-bank`, {
        attested: true,
        reason,
      } satisfies RejectBatchByBankPayload),
    );
  }

  async settleOtherwise(orderId: string, note: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${this.base}/orders/${orderId}/settle-otherwise`, {
        note,
      } satisfies SettleOrderOtherwisePayload),
    );
  }

  /** Le fichier STOCKÉ du lot — le serveur vérifie son empreinte avant de le rendre. */
  async file(batchId: string): Promise<NamedBlob> {
    return this.named('POST', `${this.base}/batches/${batchId}/file.xml`);
  }

  async audit(batchId: string): Promise<NamedBlob> {
    return this.named('GET', `${this.base}/batches/${batchId}/audit.csv`);
  }

  private async named(method: 'GET' | 'POST', url: string): Promise<NamedBlob> {
    const response = await firstValueFrom(
      this.http.request(method, url, { responseType: 'blob', observe: 'response' }),
    );
    if (response.body === null) {
      throw new Error('Le fichier est arrivé sans contenu.');
    }
    return {
      blob: response.body,
      fileName: attachmentFileName(response.headers.get('Content-Disposition')),
    };
  }
}
