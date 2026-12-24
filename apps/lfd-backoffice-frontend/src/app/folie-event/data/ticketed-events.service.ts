import { inject, Injectable } from '@angular/core';
import type {
  CancelFolieEventEventPayload,
  CorrectFolieEventEventPayload,
  DraftFolieEventEventPayload,
  DuplicateFolieEventEventPayload,
  FolieEventCreatedView,
  FolieEventEventListView,
  FolieEventEventPageView,
  FolieEventEventView,
  PublishFolieEventEventsPayload,
  RescheduleFolieEventSessionPayload,
  SetFolieEventBuyerRefundPayload,
  SetFolieEventFeaturedPayload,
  SetFolieEventSoldOutPayload,
  SetFolieEventSibilPayload,
  SetFolieEventPartnerLogosPayload,
  SetFolieEventSessionsPayload,
  SetFolieEventTicketTypesPayload,
  SetFolieEventResalePayload,
  SetFolieEventTransferPayload,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

const EVENTS = 'events';

/** Ce que la liste cherche ; un critère absent ne filtre pas. */
export interface EventListCriteria {
  readonly view: FolieEventEventListView;
  readonly legalEntityId?: string | undefined;
  readonly recurringEventId?: string | undefined;
  readonly text?: string | undefined;
}

/** Les passages d'un état à l'autre qui ne demandent que la version vue. */
export type EventMove = 'publish' | 'withdraw' | 'pause' | 'resume' | 'archive' | 'restore';

/** **Les événements** de la billetterie. Chaque écriture porte la version que l'écran montrait. */
@Injectable({ providedIn: 'root' })
export class TicketedEventsService {
  private readonly api = inject(FolieEventApi);

  /** Une page de la liste ; `after` : le `nextCursor` de la précédente. */
  search(criteria: EventListCriteria, after?: string): Promise<FolieEventEventPageView> {
    return this.api.get([EVENTS, 'search'], { ...criteria, after });
  }

  one(id: string): Promise<FolieEventEventView> {
    return this.api.get([EVENTS, id]);
  }

  draft(payload: DraftFolieEventEventPayload, intentKey: string): Promise<FolieEventCreatedView> {
    return this.api.create([EVENTS], payload, intentKey);
  }

  duplicate(
    id: string,
    payload: DuplicateFolieEventEventPayload,
    intentKey: string,
  ): Promise<FolieEventCreatedView> {
    return this.api.create([EVENTS, id, 'duplicate'], payload, intentKey);
  }

  correct(id: string, payload: CorrectFolieEventEventPayload): Promise<void> {
    return this.api.put([EVENTS, id, 'details'], payload);
  }

  setSessions(id: string, payload: SetFolieEventSessionsPayload): Promise<void> {
    return this.api.put([EVENTS, id, 'sessions'], payload);
  }

  setTicketTypes(id: string, payload: SetFolieEventTicketTypesPayload): Promise<void> {
    return this.api.put([EVENTS, id, 'ticket-types'], payload);
  }

  /** L'événement doit être suspendu ; les billets sont réémis à la nouvelle date. */
  reschedule(
    id: string,
    sessionId: string,
    payload: RescheduleFolieEventSessionPayload,
  ): Promise<void> {
    return this.api.post([EVENTS, id, 'sessions', sessionId, 'reschedule'], payload);
  }

  setBuyerRefund(id: string, payload: SetFolieEventBuyerRefundPayload): Promise<void> {
    return this.api.put([EVENTS, id, 'buyer-refund'], payload);
  }

  setTransferRules(id: string, payload: SetFolieEventTransferPayload): Promise<void> {
    return this.api.put([EVENTS, id, 'transfer'], payload);
  }

  setResale(id: string, payload: SetFolieEventResalePayload): Promise<void> {
    return this.api.put([EVENTS, id, 'resale'], payload);
  }

  setSibil(id: string, payload: SetFolieEventSibilPayload): Promise<void> {
    return this.api.put([EVENTS, id, 'sibil'], payload);
  }

  setFeatured(id: string, payload: SetFolieEventFeaturedPayload): Promise<void> {
    return this.api.put([EVENTS, id, 'featured'], payload);
  }

  setSoldOut(id: string, payload: SetFolieEventSoldOutPayload): Promise<void> {
    return this.api.put([EVENTS, id, 'sold-out'], payload);
  }

  setPartnerLogos(id: string, payload: SetFolieEventPartnerLogosPayload): Promise<void> {
    return this.api.put([EVENTS, id, 'partner-logos'], payload);
  }

  move(id: string, move: EventMove, version: number): Promise<void> {
    return this.api.post([EVENTS, id, move], { version });
  }

  cancel(id: string, payload: CancelFolieEventEventPayload): Promise<void> {
    return this.api.post([EVENTS, id, 'cancel'], payload);
  }

  /** Tout ou rien : un seul refus retient le lot. */
  publishAll(payload: PublishFolieEventEventsPayload): Promise<void> {
    return this.api.post([EVENTS, 'publish'], payload);
  }
}
