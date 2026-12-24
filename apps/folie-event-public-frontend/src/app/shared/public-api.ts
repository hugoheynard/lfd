import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  FOLIE_EVENT_ACCESS_HEADER,
  FOLIE_EVENT_INVITATION_HEADER,
  type FolieEventAcceptInvitationPayload,
  type FolieEventAcceptTransferPayload,
  type FolieEventListTicketPayload,
  type FolieEventRegistrationPayload,
  type FolieEventTicketLinksPayload,
  type FolieEventTransferPayload,
} from '@lfd/folie-event-contracts';
import { firstValueFrom } from 'rxjs';

export const PUBLIC_API = '/api/lfd/folie-event/public';

/** Le jeton du lien d'accès voyage dans un en-tête, jamais dans une adresse. */
export const accessHeaders = (token: string): Record<string, string> => ({
  [FOLIE_EVENT_ACCESS_HEADER]: token,
});

export const invitationHeaders = (token: string): Record<string, string> => ({
  [FOLIE_EVENT_INVITATION_HEADER]: token,
});

const transferOf = (ticketId: string): string =>
  `${PUBLIC_API}/tickets/${encodeURIComponent(ticketId)}/transfer`;

const resaleOf = (ticketId: string): string =>
  `${PUBLIC_API}/tickets/${encodeURIComponent(ticketId)}/resale`;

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

  /** Le destinataire reçoit un lien ; le billet reste à moi tant qu'il ne l'a pas accepté. */
  giveTicket(token: string, ticketId: string, to: FolieEventTransferPayload): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(transferOf(ticketId), to, { headers: accessHeaders(token) }),
    );
  }

  takeBackTicket(token: string, ticketId: string): Promise<void> {
    return firstValueFrom(
      this.http.delete<void>(transferOf(ticketId), { headers: accessHeaders(token) }),
    );
  }

  /** Un prix `null` : l'organisateur fixe le prix. Le billet reste à moi tant qu'il n'est pas vendu. */
  sellTicket(token: string, ticketId: string, listing: FolieEventListTicketPayload): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(resaleOf(ticketId), listing, { headers: accessHeaders(token) }),
    );
  }

  withdrawTicket(token: string, ticketId: string): Promise<void> {
    return firstValueFrom(
      this.http.delete<void>(resaleOf(ticketId), { headers: accessHeaders(token) }),
    );
  }

  acceptTicket(token: string, termsVersionId: string | null): Promise<void> {
    const payload: FolieEventAcceptTransferPayload = { termsVersionId };
    return firstValueFrom(
      this.http.post<void>(`${PUBLIC_API}/transfers/accept`, payload, {
        headers: accessHeaders(token),
      }),
    );
  }

  /** Une place par adresse ; le billet arrive par e-mail. */
  acceptInvitation(token: string, payload: FolieEventAcceptInvitationPayload): Promise<void> {
    return firstValueFrom(
      this.http.post<void>(`${PUBLIC_API}/invitations/accept`, payload, {
        headers: invitationHeaders(token),
      }),
    );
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
