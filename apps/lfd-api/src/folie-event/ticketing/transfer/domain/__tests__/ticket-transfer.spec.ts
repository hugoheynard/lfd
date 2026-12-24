import { NO_TERMS_OF_USE } from "../../../terms/domain/accepted-terms.js";
import { Ticket, type TicketPrint } from "../../../tickets/domain/ticket.js";
import {
  SessionStartedError,
  TicketAlreadyUsedError,
} from "../../../tickets/domain/ticket-errors.js";
import { TicketAttendee } from "../../../tickets/domain/ticket-attendee.js";
import { holderOfTicket } from "../../../tickets/domain/ticket-holder.js";
import {
  GiverNameUnreadableError,
  InvalidTransferError,
  TicketNotTransferableError,
  TransferNotAllowedError,
  TransferOfferClosedError,
} from "../transfer-errors.js";
import { TicketTransfer, type TransferOfferInput } from "../ticket-transfer.js";

const NOW = new Date();
const STARTS = new Date(NOW.getTime() + 10 * 24 * 3_600_000);
const PERMITTED = { transferAllowed: true, transferInvitations: false };
const PAUL = { name: "Paul Roy", email: "paul@example.fr" };

const PRINT: TicketPrint = {
  legalEntityName: "Les Arcs SAS",
  eventTitle: { fr: "Années 80" },
  startsAt: STARTS,
  venueName: "La Terrasse",
  ticketTypeName: { fr: "Plein tarif" },
  priceCents: 1500,
  vatRatePercent: 5.5,
  mention: "paid",
};

const COMMON = {
  id: "tk1",
  code: "ABCD2345",
  legalEntityId: "arcs",
  eventId: "e1",
  sessionId: "s1",
  ticketTypeId: "t1",
  holderName: "Ana",
  holderEmail: "ana@example.fr",
  issuedAt: NOW,
};

const paid = () => Ticket.issueForPurchase({ ...COMMON, purchaseId: "pu1", print: PRINT });
const invitation = () =>
  Ticket.issueAsOffer({
    ...COMMON,
    offerId: "o1",
    print: { ...PRINT, priceCents: 0, vatRatePercent: null, mention: "invitation" },
  });

function offer(over: Partial<TransferOfferInput> = {}): TicketTransfer {
  return TicketTransfer.offer({
    id: "tr1",
    ticket: paid(),
    recipient: PAUL,
    language: "fr",
    permissions: PERMITTED,
    startsAt: STARTS,
    at: NOW,
    ...over,
  });
}

describe("TicketTransfer — proposer", () => {
  it("range le destinataire comme un billet le garde, et laisse le billet au donneur", () => {
    const ticket = paid();
    const transfer = offer({
      ticket,
      recipient: { name: "  Paul   Roy ", email: "PAUL@example.fr" },
    });
    expect(transfer.snapshot()).toMatchObject({
      recipient: PAUL,
      state: "offered",
      settledAt: null,
    });
    expect(ticket.isValid).toBe(true);
  });

  it("refuse quand l'équipe ne le permet pas, et une invitation sans son réglage", () => {
    expect(() => offer({ permissions: { ...PERMITTED, transferAllowed: false } })).toThrow(
      TransferNotAllowedError,
    );
    expect(() => offer({ ticket: invitation() })).toThrow(TransferNotAllowedError);
    expect(
      offer({ ticket: invitation(), permissions: { ...PERMITTED, transferInvitations: true } })
        .isOffered,
    ).toBe(true);
  });

  it("refuse un billet entré, annulé, ou une séance commencée à l'instant près", () => {
    const entered = paid();
    entered.markEntered(NOW, "p1");
    expect(() => offer({ ticket: entered })).toThrow(TicketAlreadyUsedError);
    const cancelled = paid();
    cancelled.cancelByTeam(NOW, "Doublon", STARTS);
    expect(() => offer({ ticket: cancelled })).toThrow(TicketNotTransferableError);
    expect(() => offer({ at: STARTS })).toThrow(SessionStartedError);
    expect(offer({ at: new Date(STARTS.getTime() - 1) }).isOffered).toBe(true);
  });

  it("refuse un destinataire illisible, ou déjà le porteur", () => {
    for (const recipient of [
      { name: " ", email: PAUL.email },
      { name: PAUL.name, email: "paul" },
      { name: "Ana", email: " ANA@example.fr " },
      { name: "Gagnez sur bonsplans.com", email: PAUL.email },
    ]) {
      expect(() => offer({ recipient })).toThrow(InvalidTransferError);
    }
  });
});

describe("TicketTransfer — le nom du donneur part dans un e-mail", () => {
  const named = (holderName: string) =>
    Ticket.issueForPurchase({ ...COMMON, holderName, purchaseId: "pu1", print: PRINT });

  it("refuse un nom qui porte un lien, garde les noms à point", () => {
    for (const name of ["www.promo", "Voir https://x.io", "bonsplans.com"]) {
      expect(() => offer({ ticket: named(name) })).toThrow(GiverNameUnreadableError);
    }
    for (const name of ["J. Roy", "Anne St.Jean", "Dr.Léa Roy"]) {
      expect(offer({ ticket: named(name) }).isOffered).toBe(true);
    }
  });
});

describe("TicketTransfer — accepter, reprendre", () => {
  const neuf = { id: "tk2", code: "EFGH2345" };

  it("l'ancien billet meurt, le neuf garde la place, le prix et la commande", () => {
    const ticket = paid();
    ticket.attributeTo(TicketAttendee.of({ name: "Zoé", email: null }));
    const transfer = offer({ ticket });
    const given = transfer.accept(ticket, neuf, STARTS, NOW, NO_TERMS_OF_USE).snapshot();

    expect(ticket.snapshot()).toMatchObject({
      state: "cancelled",
      cancellationReason: "transferred",
    });
    expect(given).toMatchObject({
      ...neuf,
      sessionId: "s1",
      ticketTypeId: "t1",
      purchaseId: "pu1",
      reissuedFrom: "tk1",
      transferId: "tr1",
      holderName: PAUL.name,
      holderEmail: PAUL.email,
      attendeeName: null,
      state: "valid",
      print: PRINT,
    });
    expect(holderOfTicket(given)).toEqual({ kind: "transfer", id: "tr1" });
    expect(transfer.snapshot()).toMatchObject({ state: "accepted", settledAt: NOW });
  });

  it("une invitation donnée garde son offre d'origine, sans la porter", () => {
    const ticket = invitation();
    const transfer = offer({ ticket, permissions: { ...PERMITTED, transferInvitations: true } });
    expect(transfer.accept(ticket, neuf, STARTS, NOW, NO_TERMS_OF_USE).snapshot()).toMatchObject({
      offerId: null,
      reissuedOfferId: "o1",
    });
  });

  it("reprise, acceptée ou sur un billet annulé depuis : plus à prendre", () => {
    const withdrawn = offer();
    expect(withdrawn.withdraw(NOW)).toBe(true);
    expect(withdrawn.withdraw(NOW)).toBe(false);
    expect(() => withdrawn.accept(paid(), neuf, STARTS, NOW, NO_TERMS_OF_USE)).toThrow(
      TransferOfferClosedError,
    );

    const cancelled = paid();
    cancelled.cancelByTeam(NOW, "Doublon", STARTS);
    const transfer = offer();
    expect(() => transfer.accept(cancelled, neuf, STARTS, NOW, NO_TERMS_OF_USE)).toThrow(
      TransferOfferClosedError,
    );
    expect(transfer.isOffered).toBe(true);
  });

  it("refuse d'accepter une fois la séance commencée", () => {
    expect(() => offer().accept(paid(), neuf, STARTS, STARTS, NO_TERMS_OF_USE)).toThrow(
      SessionStartedError,
    );
  });

  it("une offre relue tranchée sans sa date est refusée", () => {
    const row = offer().snapshot();
    expect(() => TicketTransfer.restore({ ...row, state: "accepted" })).toThrow(
      InvalidTransferError,
    );
    expect(() => TicketTransfer.restore({ ...row, settledAt: NOW })).toThrow(InvalidTransferError);
  });
});
