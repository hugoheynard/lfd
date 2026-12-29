import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import type {
  DeclineManualQuotePayload,
  InvoiceManualQuotePayload,
  ManualQuoteCreatedView,
  ManualQuoteDetailView,
  ManualQuotePayload,
  ManualQuotesQuery,
  ManualQuotesView,
} from '@lfd/backoffice-contracts';

import { SIGNED_MANUAL_QUOTE_FIELD } from '@lfd/backoffice-contracts';

import { B2B_API_BASE } from '../../api/api-config';
import { intentOptions } from '../../shared/gesture-intents';

const URL = `${B2B_API_BASE}/admin/accounting/manual-quotes`;

const at = (quoteId: string, gesture = ''): string =>
  `${URL}/${encodeURIComponent(quoteId)}${gesture === '' ? '' : `/${gesture}`}`;

/**
 * **Les devis libres** (`plan-facture-libre.md`, § 2.12 decies) : lire,
 * créer, modifier un brouillon, envoyer, envoyer l'e-mail, refuser,
 * joindre l'exemplaire signé, facturer, dupliquer, télécharger le PDF. Chaque geste par intention ;
 * chaque refus est celui du serveur, qui le nomme.
 */
@Injectable({ providedIn: 'root' })
export class ManualQuotesService {
  private readonly http = inject(HttpClient);

  /** `GET` — les filtres absents ne partent pas. */
  async list(filters: ManualQuotesQuery): Promise<ManualQuotesView> {
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(filters)) {
      if (typeof value === 'string' && value !== '') {
        params[key] = value;
      }
    }
    return firstValueFrom(this.http.get<ManualQuotesView>(URL, { params }));
  }

  async one(quoteId: string): Promise<ManualQuoteDetailView> {
    return firstValueFrom(this.http.get<ManualQuoteDetailView>(at(quoteId)));
  }

  /** Crée un brouillon et rend son identifiant. */
  async create(payload: ManualQuotePayload, intentKey: string): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<ManualQuoteCreatedView>(URL, payload, intentOptions(intentKey)),
    );
    return created.id;
  }

  /** Modifie un brouillon : la saisie entière. */
  async revise(quoteId: string, payload: ManualQuotePayload, intentKey: string): Promise<void> {
    await firstValueFrom(this.http.put<void>(at(quoteId), payload, intentOptions(intentKey)));
  }

  /** Envoie (`send`), demande l'e-mail (`notice`) : rien à rendre. */
  async gesture(quoteId: string, gesture: 'send' | 'notice', intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(at(quoteId, gesture), null, intentOptions(intentKey)),
    );
  }

  async decline(quoteId: string, reason: string, intentKey: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(
        at(quoteId, 'decline'),
        { reason } satisfies DeclineManualQuotePayload,
        intentOptions(intentKey),
      ),
    );
  }

  /** Transforme le devis en facture, sous ce choix comptable ; rend la facture. */
  async invoice(quoteId: string, activityId: string, intentKey: string): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<ManualQuoteCreatedView>(
        at(quoteId, 'invoice'),
        { activityId } satisfies InvoiceManualQuotePayload,
        intentOptions(intentKey),
      ),
    );
    return created.id;
  }

  /** Rend le brouillon neuf. */
  async duplicate(quoteId: string, intentKey: string): Promise<string> {
    const created = await firstValueFrom(
      this.http.post<ManualQuoteCreatedView>(
        at(quoteId, 'duplicate'),
        null,
        intentOptions(intentKey),
      ),
    );
    return created.id;
  }

  /** Joint l'exemplaire signé, ou remplace le précédent. */
  async attachSigned(quoteId: string, file: File, intentKey: string): Promise<void> {
    const form = new FormData();
    form.append(SIGNED_MANUAL_QUOTE_FIELD, file, file.name);
    await firstValueFrom(
      this.http.put<void>(at(quoteId, 'signed'), form, intentOptions(intentKey)),
    );
  }

  async signed(quoteId: string): Promise<Blob> {
    return firstValueFrom(this.http.get(at(quoteId, 'signed'), { responseType: 'blob' }));
  }

  async document(quoteId: string): Promise<Blob> {
    return firstValueFrom(this.http.get(at(quoteId, 'pdf'), { responseType: 'blob' }));
  }
}
