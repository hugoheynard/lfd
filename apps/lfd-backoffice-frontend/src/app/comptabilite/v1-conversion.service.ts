import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { V1ConversionJournalPageView, V1ConversionStateView } from '@lfd/contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

/**
 * **La conversion des factures v1** (plan
 * `documentation/comptabilite/facturation/plan-conversion-au-back-office.md`,
 * § 4), sous le droit `invoicing_v1_conversion`. Chaque refus est un 409 qui
 * nomme le cas ; l'écran l'affiche tel quel.
 */
@Injectable({ providedIn: 'root' })
export class V1ConversionService {
  private readonly http = inject(HttpClient);
  private readonly base = `${B2B_API_BASE}/admin/accounting/v1-conversion`;

  state(): Promise<V1ConversionStateView> {
    return firstValueFrom(this.http.get<V1ConversionStateView>(this.base));
  }

  /** Ouvre pour deux heures ; une fois par intention. */
  open(intentKey: string): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(`${this.base}/window`, null, intentOptions(intentKey)),
    );
  }

  /** L'essai à sec : idempotent côté serveur, sans clé. Le rapport se relit par `state()`. */
  dryRun(): Promise<void> {
    return firstValueFrom(this.http.post<void>(`${this.base}/dry-runs`, null));
  }

  /** Reprouve tout puis convertit tout, ou rien ; une fois par intention. */
  convert(intentKey: string): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(`${this.base}/conversions`, null, intentOptions(intentKey)),
    );
  }

  journal(page: number, pageSize: number): Promise<V1ConversionJournalPageView> {
    return firstValueFrom(
      this.http.get<V1ConversionJournalPageView>(`${this.base}/journal`, {
        params: { page, pageSize },
      }),
    );
  }

  /**
   * Le logo d'origine, ressorti du PDF archivé. Un refus arrive en `Blob` (la
   * requête attend une image) : son corps JSON est relu pour que le message du
   * serveur atteigne l'écran.
   */
  async logo(invoiceId: string): Promise<Blob> {
    try {
      return await firstValueFrom(
        this.http.get(`${this.base}/${encodeURIComponent(invoiceId)}/logo`, {
          responseType: 'blob',
        }),
      );
    } catch (caught) {
      throw await withReadableBody(caught);
    }
  }
}

async function withReadableBody(caught: unknown): Promise<unknown> {
  if (!(caught instanceof HttpErrorResponse) || !(caught.error instanceof Blob)) {
    return caught;
  }
  try {
    const body: unknown = JSON.parse(await caught.error.text());
    return new HttpErrorResponse({
      error: body,
      status: caught.status,
      statusText: caught.statusText,
      ...(caught.url === null ? {} : { url: caught.url }),
    });
  } catch {
    return caught;
  }
}
