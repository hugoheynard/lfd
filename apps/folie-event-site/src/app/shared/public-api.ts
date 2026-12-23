import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  FOLIE_EVENT_ACCESS_HEADER,
  type FolieEventRegistrationPayload,
  type FolieEventTicketLinksPayload,
} from '@lfd/folie-event-contracts';
import { firstValueFrom } from 'rxjs';

export const PUBLIC_API = '/api/lfd/folie-event/public';

/** Le jeton du lien d'accès voyage dans un en-tête, jamais dans une adresse. */
export const accessHeaders = (token: string): Record<string, string> => ({
  [FOLIE_EVENT_ACCESS_HEADER]: token,
});

/** Les gestes du public. Les lectures passent par `httpResource`, dans leur écran. */
@Injectable({ providedIn: 'root' })
export class PublicApi {
  private readonly http = inject(HttpClient);

  register(slug: string, payload: FolieEventRegistrationPayload): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(
        `${PUBLIC_API}/events/${encodeURIComponent(slug)}/registrations`,
        payload,
      ),
    );
  }

  requestTicketLinks(payload: FolieEventTicketLinksPayload): Promise<void> {
    return firstValueFrom(this.http.post<void>(`${PUBLIC_API}/ticket-links`, payload));
  }

  returnTicket(token: string, ticketId: string): Promise<void> {
    return this.onTicket(token, ticketId, 'cancel');
  }

  askRefund(token: string, ticketId: string): Promise<void> {
    return this.onTicket(token, ticketId, 'refund-wish');
  }

  invoice(token: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`${PUBLIC_API}/tickets/invoice`, {
        headers: accessHeaders(token),
        responseType: 'blob',
      }),
    );
  }

  private onTicket(
    token: string,
    ticketId: string,
    gesture: 'cancel' | 'refund-wish',
  ): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(
        `${PUBLIC_API}/tickets/${encodeURIComponent(ticketId)}/${gesture}`,
        null,
        { headers: accessHeaders(token) },
      ),
    );
  }
}
