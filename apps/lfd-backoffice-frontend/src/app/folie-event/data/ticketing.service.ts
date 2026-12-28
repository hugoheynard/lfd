import { inject, Injectable } from '@angular/core';
import type {
  AttributeFolieEventTicketPayload,
  CancelFolieEventTicketPayload,
  FolieEventGuestsPageView,
  FolieEventResalesPageView,
  FolieEventCreatedView,
  FolieEventMessageAudienceView,
  FolieEventOfferLinkView,
  OpenFolieEventOfferLinkPayload,
  FolieEventSentMessageView,
  WriteFolieEventMessagePayload,
  FolieEventOfferedTicketsView,
  FolieEventOfferReportView,
  FolieEventSeatsView,
  OfferFolieEventTicketsPayload,
  SetFolieEventOfferQuotaPayload,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

const EVENTS = 'events';

/** Une page des inscrits : une recherche par nom ou e-mail, et une fenêtre. */
export interface GuestsQuery {
  readonly q: string;
  readonly offset: number;
  readonly limit: number;
}

/**
 * **La billetterie vue par l'équipe** (`plan-e2.md`, § 8.2) : les places, les
 * inscrits, les billets offerts et leur bilan, le renvoi et l'annulation d'un billet.
 */
@Injectable({ providedIn: 'root' })
export class TicketingService {
  private readonly api = inject(FolieEventApi);

  seats(eventId: string): Promise<FolieEventSeatsView> {
    return this.api.get([EVENTS, eventId, 'seats']);
  }

  /** Une recherche vide ne part pas : le serveur refuse un `q` vide. */
  guests(eventId: string, { q, offset, limit }: GuestsQuery): Promise<FolieEventGuestsPageView> {
    const text = q.trim();
    return this.api.get([EVENTS, eventId, 'guests'], {
      q: text === '' ? undefined : text,
      offset: String(offset),
      limit: String(limit),
    });
  }

  /** Tous les inscrits, un billet par ligne. */
  guestsFile(eventId: string): Promise<Blob> {
    return this.api.file([EVENTS, eventId, 'guests', 'export']);
  }

  /** Les reventes : celles en vente d'abord, puis les plus récentes. */
  resales(
    eventId: string,
    { offset, limit }: { readonly offset: number; readonly limit: number },
  ): Promise<FolieEventResalesPageView> {
    return this.api.get([EVENTS, eventId, 'resales'], {
      offset: String(offset),
      limit: String(limit),
    });
  }

  /** Tout ou rien, sous la clé d'intention du geste : un double clic n'offre pas deux fois. */
  offer(
    eventId: string,
    payload: OfferFolieEventTicketsPayload,
    intentKey: string,
  ): Promise<FolieEventOfferedTicketsView> {
    return this.api.send([EVENTS, eventId, 'offered-tickets'], payload, intentKey);
  }

  /** Les messages déjà partis aux inscrits, le plus récent d'abord. */
  messages(eventId: string): Promise<readonly FolieEventSentMessageView[]> {
    return this.api.get([EVENTS, eventId, 'messages']);
  }

  messageAudience(eventId: string, sessionId: string): Promise<FolieEventMessageAudienceView> {
    return this.api.get([EVENTS, eventId, 'messages', 'audience'], { sessionId });
  }

  /** Sous la clé d'intention du geste : un double clic n'écrit pas deux fois à tout le monde. */
  sendMessage(
    eventId: string,
    payload: WriteFolieEventMessagePayload,
    intentKey: string,
  ): Promise<FolieEventCreatedView> {
    return this.api.create([EVENTS, eventId, 'messages'], payload, intentKey);
  }

  /** À l'adresse de sa propre fiche. */
  testMessage(
    eventId: string,
    payload: WriteFolieEventMessagePayload,
    intentKey: string,
  ): Promise<void> {
    return this.api.send([EVENTS, eventId, 'messages', 'test'], payload, intentKey);
  }

  /** Les liens d'invitation, le plus récent d'abord. */
  offerLinks(eventId: string): Promise<readonly FolieEventOfferLinkView[]> {
    return this.api.get([EVENTS, eventId, 'offer-links']);
  }

  openOfferLink(
    eventId: string,
    payload: OpenFolieEventOfferLinkPayload,
    intentKey: string,
  ): Promise<FolieEventCreatedView> {
    return this.api.create([EVENTS, eventId, 'offer-links'], payload, intentKey);
  }

  /** Plus personne n'y prend de place ; les billets déjà pris restent. */
  closeOfferLink(linkId: string): Promise<void> {
    return this.api.post(['offer-links', linkId, 'close'], {});
  }

  offerReport(eventId: string): Promise<FolieEventOfferReportView> {
    return this.api.get([EVENTS, eventId, 'offer-report']);
  }

  setOfferQuota(eventId: string, payload: SetFolieEventOfferQuotaPayload): Promise<void> {
    return this.api.put([EVENTS, eventId, 'offer-quota'], payload);
  }

  /** À l'adresse de l'inscription ou de la commande ; un double clic n'envoie qu'un e-mail. */
  resendTickets(kind: 'registration' | 'purchase', id: string, intentKey: string): Promise<void> {
    const holders = kind === 'purchase' ? 'purchases' : 'registrations';
    return this.api.send([holders, id, 'resend'], {}, intentKey);
  }

  attributeTicket(ticketId: string, payload: AttributeFolieEventTicketPayload): Promise<void> {
    return this.api.put(['tickets', ticketId, 'attendee'], payload);
  }

  async cancelTicket(ticketId: string, payload: CancelFolieEventTicketPayload): Promise<void> {
    await this.api.post(['tickets', ticketId, 'cancel'], payload);
  }
}
