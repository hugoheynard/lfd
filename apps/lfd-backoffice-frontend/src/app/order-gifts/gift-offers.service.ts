import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { GiftOfferCreated, GiftOfferPayload, GiftOfferView } from '@lfd/backoffice-contracts';
import { firstValueFrom } from 'rxjs';

import { B2B_API_BASE } from '../api/api-config';
import { intentOptions } from '../shared/gesture-intents';

/**
 * **Les cadeaux de commande** — `/admin/gift-offers`, sous `lfc_order_gifts`
 * (`documentation/promotions/plan-cadeaux-de-commande.md`). Pas de suppression :
 * une offre s'archive.
 */
@Injectable({ providedIn: 'root' })
export class GiftOffersService {
  private readonly http = inject(HttpClient);
  private readonly base = `${B2B_API_BASE}/admin/gift-offers`;

  /** Toutes, archivées comprises. */
  list(): Promise<readonly GiftOfferView[]> {
    return firstValueFrom(this.http.get<readonly GiftOfferView[]>(this.base));
  }

  /** Crée une offre, une fois par intention (`Idempotency-Key`). */
  create(payload: GiftOfferPayload, intentKey: string): Promise<GiftOfferCreated> {
    return firstValueFrom(
      this.http.post<GiftOfferCreated>(this.base, payload, intentOptions(intentKey)),
    );
  }

  edit(id: string, payload: GiftOfferPayload): Promise<void> {
    return firstValueFrom(this.http.put<void>(this.url(id), payload));
  }

  pause(id: string): Promise<void> {
    return firstValueFrom(this.http.put<void>(`${this.url(id)}/pause`, {}));
  }

  resume(id: string): Promise<void> {
    return firstValueFrom(this.http.put<void>(`${this.url(id)}/resume`, {}));
  }

  /** Définitif : une offre archivée ne rouvre pas. */
  archive(id: string): Promise<void> {
    return firstValueFrom(this.http.put<void>(`${this.url(id)}/archive`, {}));
  }

  private url(id: string): string {
    return `${this.base}/${encodeURIComponent(id)}`;
  }
}
