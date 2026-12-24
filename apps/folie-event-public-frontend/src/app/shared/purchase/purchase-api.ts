import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  FOLIE_EVENT_SELECTION_HEADER,
  type FolieEventAcceptTermsPayload,
  type FolieEventBillingPayload,
  type FolieEventFunnelPayload,
  type FolieEventHoldResalePayload,
  type FolieEventHoldSeatsPayload,
  type FolieEventOpenSelectionPayload,
  type FolieEventPaymentStartView,
  type FolieEventPromoCodePayload,
  type FolieEventSelectionOpenedView,
  type FolieEventSelectionView,
} from '@lfd/folie-event-contracts';
import { firstValueFrom } from 'rxjs';

import { PUBLIC_API } from '../public-api';

/** De quoi ouvrir une sélection : son identifiant dans l'adresse, son secret dans l'en-tête. */
export interface SelectionKey {
  readonly id: string;
  readonly secret: string;
}

/** Les appels de l'achat, un par route. Les règles d'enchaînement sont dans {@link SeatKeeping}. */
@Injectable({ providedIn: 'root' })
export class PurchaseApi {
  private readonly http = inject(HttpClient);

  open(payload: FolieEventOpenSelectionPayload): Promise<FolieEventSelectionOpenedView> {
    return firstValueFrom(
      this.http.post<FolieEventSelectionOpenedView>(`${PUBLIC_API}/selections`, payload),
    );
  }

  read(key: SelectionKey): Promise<FolieEventSelectionView> {
    return firstValueFrom(
      this.http.get<FolieEventSelectionView>(selectionUrl(key), { headers: headersOf(key) }),
    );
  }

  /** ⚠️ Garde de NOUVELLES places à chaque appel : relire la sélection avant de renvoyer. */
  hold(key: SelectionKey, payload: FolieEventHoldSeatsPayload): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(`${selectionUrl(key)}/lines`, payload, { headers: headersOf(key) }),
    );
  }

  /** ⚠️ Garde d'AUTRES billets en revente à chaque appel, comme {@link hold}. */
  holdResale(key: SelectionKey, payload: FolieEventHoldResalePayload): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(`${selectionUrl(key)}/resale-lines`, payload, {
        headers: headersOf(key),
      }),
    );
  }

  release(key: SelectionKey, lineId: string): Promise<void> {
    return firstValueFrom(
      this.http.delete<void>(`${selectionUrl(key)}/lines/${encodeURIComponent(lineId)}`, {
        headers: headersOf(key),
      }),
    );
  }

  applyPromo(key: SelectionKey, payload: FolieEventPromoCodePayload): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(`${selectionUrl(key)}/promo`, payload, { headers: headersOf(key) }),
    );
  }

  giveBilling(key: SelectionKey, payload: FolieEventBillingPayload): Promise<void> {
    return firstValueFrom(
      this.http.put<void>(`${selectionUrl(key)}/billing`, payload, { headers: headersOf(key) }),
    );
  }

  /** Ce que l'écran montrait ; autre chose est en vigueur : 409, et la sélection se relit. */
  acceptTerms(key: SelectionKey, payload: FolieEventAcceptTermsPayload): Promise<void> {
    return firstValueFrom(
      this.http.put<void>(`${selectionUrl(key)}/terms`, payload, { headers: headersOf(key) }),
    );
  }

  /** Rejoué, il rend le même paiement : il n'en crée jamais un second. */
  pay(key: SelectionKey): Promise<FolieEventPaymentStartView> {
    return firstValueFrom(
      this.http.post<FolieEventPaymentStartView>(`${selectionUrl(key)}/pay`, null, {
        headers: headersOf(key),
      }),
    );
  }

  /** Un compteur anonyme : son échec ne regarde pas l'acheteur. */
  async count(payload: FolieEventFunnelPayload): Promise<void> {
    try {
      await firstValueFrom(this.http.post<void>(`${PUBLIC_API}/funnel`, payload));
    } catch {
      // Rien à dire, rien à refaire : une étape de moins au compteur.
    }
  }
}

const selectionUrl = ({ id }: SelectionKey): string =>
  `${PUBLIC_API}/selections/${encodeURIComponent(id)}`;

const headersOf = ({ secret }: SelectionKey): Record<string, string> => ({
  [FOLIE_EVENT_SELECTION_HEADER]: secret,
});
