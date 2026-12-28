import { inject, Injectable } from '@angular/core';
import type {
  DeclareFolieEventPromoCodePayload,
  FolieEventCardAccountsView,
  FolieEventFunnelView,
  FolieEventPriceHistoryView,
  FolieEventSalesCurveView,
  FolieEventPromoCodeView,
  FolieEventPublicationGapsView,
  FolieEventRevenueSimulationView,
  ReviseFolieEventPromoCodePayload,
  SetFolieEventPaymentPayload,
  SetFolieEventPriceStepsPayload,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

const EVENTS = 'events';

/** **Les réglages de vente d'un événement** : encaissement, prix, codes promo, parcours. */
@Injectable({ providedIn: 'root' })
export class SalesService {
  private readonly api = inject(FolieEventApi);

  /** Les comptes prêts à encaisser pour la société de l'événement. */
  cardAccounts(eventId: string): Promise<FolieEventCardAccountsView> {
    return this.api.get([EVENTS, eventId, 'card-accounts']);
  }

  /** Ce que la publication refuserait maintenant. */
  publicationGaps(eventId: string): Promise<FolieEventPublicationGapsView> {
    return this.api.get([EVENTS, eventId, 'publication-gaps']);
  }

  setPayment(eventId: string, payload: SetFolieEventPaymentPayload): Promise<void> {
    return this.api.put([EVENTS, eventId, 'payment'], payload);
  }

  setPriceSteps(
    eventId: string,
    ticketTypeId: string,
    payload: SetFolieEventPriceStepsPayload,
  ): Promise<void> {
    return this.api.put([EVENTS, eventId, 'ticket-types', ticketTypeId, 'price-steps'], payload);
  }

  /** Les places prises, par jour et par tarif. */
  salesCurve(eventId: string): Promise<FolieEventSalesCurveView> {
    return this.api.get([EVENTS, eventId, 'sales-curve']);
  }

  /** Quel prix, quand et par qui. */
  priceHistory(eventId: string): Promise<FolieEventPriceHistoryView> {
    return this.api.get([EVENTS, eventId, 'price-history']);
  }

  simulation(eventId: string): Promise<FolieEventRevenueSimulationView> {
    return this.api.get([EVENTS, eventId, 'revenue-simulation']);
  }

  /** Archivés compris. */
  promoCodes(eventId: string): Promise<readonly FolieEventPromoCodeView[]> {
    return this.api.get([EVENTS, eventId, 'promo-codes']);
  }

  /** Sans clé d'intention : les lettres d'un code sont uniques, un double envoi est refusé. */
  async declarePromoCode(
    eventId: string,
    payload: DeclareFolieEventPromoCodePayload,
  ): Promise<void> {
    await this.api.post<unknown>([EVENTS, eventId, 'promo-codes'], payload);
  }

  async revisePromoCode(
    eventId: string,
    promoCodeId: string,
    payload: ReviseFolieEventPromoCodePayload,
  ): Promise<void> {
    await this.api.put([EVENTS, eventId, 'promo-codes', promoCodeId], payload);
  }

  archivePromoCode(eventId: string, promoCodeId: string): Promise<void> {
    return this.api.post([EVENTS, eventId, 'promo-codes', promoCodeId, 'archive'], {});
  }

  funnel(eventId: string): Promise<FolieEventFunnelView> {
    return this.api.get([EVENTS, eventId, 'funnel']);
  }
}
