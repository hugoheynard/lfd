import { Injectable } from "@nestjs/common";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import {
  OpenSessions,
  type CompanyWall,
  type OpenSession,
} from "../../../programme/channels/index.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { TicketIssuerUnknownError } from "../../registration/domain/registration-errors.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { SeatClaim } from "../../seats/domain/seat-claim.js";
import { TicketCodes } from "../../tickets/domain/ports/ticket-codes.js";
import { TicketRepository } from "../../tickets/domain/ports/ticket.repository.js";
import { Ticket, type TicketPrint } from "../../tickets/domain/ticket.js";
import { OfferEventClosedError, OfferTargetNotFoundError } from "../domain/offer-errors.js";
import { assertWithinOfferQuota, assertWithinStaffQuota } from "../domain/offer-quota.js";
import { ticketCountOf, type OfferRecipient } from "../domain/offer-recipient.js";
import { OfferedTickets } from "../domain/ports/offered-tickets.js";
import { TicketOfferRepository } from "../domain/ports/ticket-offer.repository.js";
import { TicketOffer, type OfferReason } from "../domain/ticket-offer.js";

/** Un tarif de la séance, tel que le programme le donne. */
type TicketType = OpenSession["ticketTypes"][number];

export interface OfferRequest {
  readonly eventId: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
  readonly reason: OfferReason;
  readonly note: string;
  readonly recipients: readonly OfferRecipient[];
  readonly offeredBy: string;
  readonly scope: CompanyWall;
  readonly at: Date;
}

/** Ce que l'offre a émis : de quoi la journaliser, sans nommer personne. */
export interface SeatedOfferOutcome {
  readonly legalEntityId: string;
  readonly eventTitle: string;
  readonly ticketIds: readonly string[];
  /** Une offre par billet, dans le même ordre. */
  readonly offerIds: readonly string[];
  readonly valueCents: number;
}

/**
 * **Offrir des billets, dans sa transaction** (`plan-e2.md`, § 5.5). À
 * appeler sous une unité de travail ; l'ordre est celui des verrous du plan :
 *
 * 1. la séance, lue au programme — l'événement verrouillé en partage ;
 * 2. le mur, l'événement en ligne, le tarif ;
 * 3. le verrou des offres de l'événement, puis le quota d'offerts
 *    et la part de la personne ;
 * 4. les places, prises dans la jauge pour toute la liste d'un coup — la
 *    fenêtre de vente et le plafond par adresse ne comptent pas, la jauge
 *    toujours ;
 * 5. les offres, puis leurs billets.
 *
 * Tout ou rien : un refus à n'importe quelle étape annule la transaction.
 */
@Injectable()
export class SeatedOffer {
  constructor(
    private readonly sessions: OpenSessions,
    private readonly names: EntityNames,
    private readonly offered: OfferedTickets,
    private readonly stock: SeatStock,
    private readonly offers: TicketOfferRepository,
    private readonly tickets: TicketRepository,
    private readonly codes: TicketCodes,
    private readonly ids: IdGenerator,
    private readonly mails: FolieEventMails,
  ) {}

  /**
   * @throws {OfferTargetNotFoundError} l'événement, la séance ou le tarif n'est pas là, ou hors du mur.
   * @throws {OfferEventClosedError} l'événement n'est ni publié ni suspendu.
   * @throws {OfferQuotaReachedError} le quota d'offerts serait dépassé.
   * @throws {StaffOfferQuotaReachedError} la part de la personne serait dépassée.
   * @throws {SessionFullError} la séance n'a plus assez de places.
   * @throws {TicketTypeSoldOutError} le tarif a atteint son quota.
   */
  async offer(request: OfferRequest): Promise<SeatedOfferOutcome> {
    const { open, type } = await this.targetOf(request);
    const count = ticketCountOf(request.recipients);
    const held = await this.offered.heldUnderLock(
      open.legalEntityId,
      open.eventId,
      request.offeredBy,
    );
    assertWithinOfferQuota(open.offerQuota, held.total, count);
    assertWithinStaffQuota(open.offerQuotaPerStaff, held.byStaff, count);
    await this.stock.take(
      SeatClaim.of({
        legalEntityId: open.legalEntityId,
        eventId: open.eventId,
        sessionId: open.session.id,
        capacity: open.session.capacity,
        lines: [{ ticketTypeId: type.id, quota: type.quota, count }],
      }),
    );
    const print = await this.printOf(open, type);
    const issued = request.recipients.flatMap((recipient) =>
      Array.from({ length: recipient.count }, () =>
        this.issued(request, { open, typeId: type.id, print }, recipient),
      ),
    );
    await this.offers.add(issued.map(({ offer }) => offer));
    await this.tickets.issue(issued.map(({ ticket }) => ticket));
    await this.tellRecipients(issued);
    return {
      legalEntityId: open.legalEntityId,
      eventTitle: open.title.fr,
      ticketIds: issued.map(({ ticket }) => ticket.id),
      offerIds: issued.map(({ offer }) => offer.id),
      valueCents: print.priceCents * count,
    };
  }

  /** La séance sous le verrou de l'événement, derrière le mur ; l'événement en ligne. */
  private async targetOf(
    request: OfferRequest,
  ): Promise<{ readonly open: OpenSession; readonly type: TicketType }> {
    const open = await this.sessions.of(request.sessionId);
    if (open?.eventId !== request.eventId || !request.scope.includes(open.legalEntityId)) {
      throw new OfferTargetNotFoundError();
    }
    const type = open.ticketTypes.find(({ id }) => id === request.ticketTypeId);
    if (type === undefined) {
      throw new OfferTargetNotFoundError();
    }
    if (open.status === "closed") {
      throw new OfferEventClosedError(open.title.fr);
    }
    return { open, type };
  }

  private async printOf(open: OpenSession, type: TicketType): Promise<TicketPrint> {
    const names = await this.names.namesOf([open.legalEntityId]);
    const legalEntityName = names.get(open.legalEntityId);
    if (legalEntityName === undefined) {
      throw new TicketIssuerUnknownError(open.legalEntityId);
    }
    return {
      legalEntityName,
      eventTitle: open.title,
      startsAt: open.session.startsAt,
      venueName: open.venueName,
      ticketTypeName: type.name,
      priceCents: type.priceCents,
      mention: "invitation",
    };
  }

  /**
   * Un e-mail `folie-event.offered` par billet (`fe.offered:<billet>`), dans la
   * transaction de l'offre : une offre refusée n'envoie rien.
   */
  private async tellRecipients(
    issued: readonly { readonly offer: TicketOffer; readonly ticket: Ticket }[],
  ): Promise<void> {
    for (const { offer, ticket } of issued) {
      const offered = offer.snapshot();
      const snapshot = ticket.snapshot();
      await this.mails.offered(
        {
          holder: { kind: "offer", id: offered.id },
          legalEntityId: offered.legalEntityId,
          eventId: offered.eventId,
          holderName: snapshot.holderName,
          email: snapshot.holderEmail,
          language: offered.language,
          acceptedTermsVersionId: null,
          tickets: [snapshot],
        },
        `fe.offered:${snapshot.id}`,
      );
    }
  }

  private issued(
    { reason, note, offeredBy, at }: OfferRequest,
    { open, typeId, print }: IssuedFrom,
    recipient: OfferRecipient,
  ): { readonly offer: TicketOffer; readonly ticket: Ticket } {
    const { legalEntityId, eventId } = open;
    const offer = TicketOffer.make({
      id: this.ids.next(),
      legalEntityId,
      eventId,
      reason,
      note,
      offeredBy,
      language: recipient.language,
      valueCents: print.priceCents,
      offeredAt: at,
    });
    const ticket = Ticket.issueAsOffer({
      id: this.ids.next(),
      code: this.codes.next(),
      legalEntityId,
      eventId,
      sessionId: open.session.id,
      ticketTypeId: typeId,
      offerId: offer.id,
      holderName: recipient.name,
      holderEmail: recipient.email,
      print,
      issuedAt: at,
    });
    return { offer, ticket };
  }
}

interface IssuedFrom {
  readonly open: OpenSession;
  readonly typeId: string;
  readonly print: TicketPrint;
}
