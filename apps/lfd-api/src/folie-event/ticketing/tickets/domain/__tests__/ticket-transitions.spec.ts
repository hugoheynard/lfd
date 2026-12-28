import { TICKET_CODE_ALPHABET } from "../ticket-code.js";
import {
  InvalidTicketError,
  SessionStartedError,
  TicketAlreadyUsedError,
} from "../ticket-errors.js";
import { MAX_CANCELLATION_NOTE, Ticket, type RegisteredTicketInput } from "../ticket.js";

// Les dates sont le sujet et ne se comparent qu'entre elles.
const ISSUED = new Date("2026-03-01T10:00:00.000Z");
const NOW = new Date("2026-03-05T10:00:00.000Z");
const STARTS = new Date("2026-03-20T21:00:00.000Z");
const MS_BEFORE_START = new Date(STARTS.getTime() - 1);
const AFTER_START = new Date(STARTS.getTime() + 3_600_000);
const ENTERED = new Date("2026-03-20T21:12:00.000Z");

function input(over: Partial<RegisteredTicketInput> = {}): RegisteredTicketInput {
  return {
    id: "tk1",
    code: "ABCD2345",
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    registrationId: "r1",
    holderName: "Ana",
    holderEmail: "ana@example.fr",
    print: {
      legalEntityName: "Les Arcs SAS",
      eventTitle: { fr: "Années 80" },
      startsAt: STARTS,
      venueName: null,
      ticketTypeName: { fr: "Entrée libre" },
      priceCents: 0,
      mention: "free",
    },
    issuedAt: ISSUED,
    ...over,
  };
}

const valid = () => Ticket.issueForRegistration(input());

function used(): Ticket {
  const ticket = valid();
  ticket.markEntered(ENTERED, "p1");
  return ticket;
}

/** Un billet rendu par son porteur, le plus ancien motif d'annulation. */
function returned(): Ticket {
  const ticket = valid();
  ticket.returnByHolder(NOW, STARTS);
  return ticket;
}

describe("Ticket — les trois états, chaque geste dans chaque sens", () => {
  describe("un billet entré (`used`) : il a servi, il ne bouge plus", () => {
    it("se rend plus, même la séance commencée : « déjà servi » prime sur « commencée »", () => {
      // Le porteur à qui l'on dirait « la séance a commencé » croirait que
      // son billet est encore bon : le refus doit dire qu'il est entré.
      const ticket = used();
      expect(() => ticket.returnByHolder(AFTER_START, STARTS)).toThrow(TicketAlreadyUsedError);
      expect(() => ticket.returnByHolder(NOW, STARTS)).toThrow(TicketAlreadyUsedError);
    });

    it("ne s'annule pas par l'équipe, avant comme après le début de la séance", () => {
      const ticket = used();
      expect(() => ticket.cancelByTeam(NOW, "Doublon", STARTS)).toThrow(TicketAlreadyUsedError);
      expect(() => ticket.cancelByTeam(AFTER_START, "Doublon", STARTS)).toThrow(
        TicketAlreadyUsedError,
      );
    });

    it("un refus ne laisse aucune trace : état, entrée et motif sont intacts", () => {
      const ticket = used();
      const before = ticket.snapshot();
      expect(() => ticket.cancelByTeam(NOW, "Doublon", STARTS)).toThrow(TicketAlreadyUsedError);
      expect(() => ticket.returnByHolder(NOW, STARTS)).toThrow(TicketAlreadyUsedError);
      expect(ticket.cancelWithEvent(NOW)).toBe(false);
      expect(ticket.snapshot()).toEqual(before);
      expect(before).toMatchObject({
        state: "used",
        firstEntryAt: ENTERED,
        cancelledAt: null,
        cancellationReason: null,
        cancellationNote: null,
      });
    });

    it("entre une seconde fois : doublon, la première entrée reste celle qui fait foi", () => {
      const ticket = used();
      expect(ticket.markEntered(AFTER_START, "p2")).toBe("duplicate");
      expect(ticket.snapshot()).toMatchObject({ firstEntryAt: ENTERED, firstEntryPassage: "p1" });
    });
  });

  describe("un billet annulé : il garde son premier motif, quoi qu'on lui demande ensuite", () => {
    it("rendu, puis annulé par l'équipe ou avec la soirée : rien ne change", () => {
      const ticket = returned();
      const before = ticket.snapshot();
      expect(ticket.cancelByTeam(AFTER_START, "Doublon", STARTS)).toBeNull();
      expect(ticket.cancelWithEvent(AFTER_START)).toBe(false);
      expect(ticket.snapshot()).toEqual(before);
      expect(before).toMatchObject({
        cancellationReason: "returned_by_holder",
        cancelledAt: NOW,
        cancellationNote: null,
      });
    });

    it("annulé par l'équipe, puis rendu ou annulé avec la soirée : motif et note d'origine", () => {
      const ticket = valid();
      ticket.cancelByTeam(NOW, "  Doublon  ", STARTS);
      const before = ticket.snapshot();
      expect(ticket.returnByHolder(NOW, STARTS)).toBe(false);
      expect(ticket.cancelWithEvent(AFTER_START)).toBe(false);
      expect(ticket.snapshot()).toEqual(before);
      expect(before).toMatchObject({
        cancellationReason: "cancelled_by_team",
        cancellationNote: "Doublon",
      });
    });

    it("annulé avec la soirée, puis rendu : le geste ne fait rien, même la séance commencée", () => {
      // Refait, le geste ne fait rien : il ne devient pas un refus parce que
      // l'heure a passé entre-temps.
      const ticket = valid();
      ticket.cancelWithEvent(NOW);
      expect(ticket.returnByHolder(AFTER_START, STARTS)).toBe(false);
      expect(ticket.snapshot()).toMatchObject({
        cancellationReason: "event_cancelled",
        cancelledAt: NOW,
      });
    });

    it.each([
      ["rendu", returned],
      [
        "annulé par l'équipe",
        () => {
          const ticket = valid();
          ticket.cancelByTeam(NOW, "Doublon", STARTS);
          return ticket;
        },
      ],
      [
        "annulé avec la soirée",
        () => {
          const ticket = valid();
          ticket.cancelWithEvent(NOW);
          return ticket;
        },
      ],
    ])("%s, il passe la porte : classé `cancelled`, jamais entré", (_case, make) => {
      const ticket = make();
      expect(ticket.markEntered(ENTERED, "p1")).toBe("cancelled");
      expect(ticket.snapshot()).toMatchObject({
        state: "cancelled",
        firstEntryAt: null,
        firstEntryPassage: null,
      });
    });
  });

  describe("un billet valide", () => {
    it("entre, puis ne retombe jamais en `valid` : aucun geste ne le rend", () => {
      const ticket = used();
      ticket.cancelWithEvent(NOW);
      expect(ticket.isValid).toBe(false);
      expect(ticket.isUsed).toBe(true);
    });
  });
});

describe("Ticket — les bornes du temps sont exclusives pour le public, la place suit le même instant", () => {
  it("se rend une milliseconde avant la séance, plus à l'instant même", () => {
    expect(valid().returnByHolder(MS_BEFORE_START, STARTS)).toBe(true);
    const ticket = valid();
    expect(() => ticket.returnByHolder(STARTS, STARTS)).toThrow(SessionStartedError);
    expect(ticket.isValid).toBe(true);
  });

  it("l'équipe annule à l'instant de la séance : la place ne revient pas ; une milliseconde avant, si", () => {
    expect(valid().cancelByTeam(MS_BEFORE_START, "Doublon", STARTS)).toEqual({
      seatReturns: true,
      note: "Doublon",
    });
    expect(valid().cancelByTeam(STARTS, "Doublon", STARTS)).toEqual({
      seatReturns: false,
      note: "Doublon",
    });
  });
});

describe("Ticket — le motif de l'équipe", () => {
  it("accepte 500 caractères, refuse 501, et juge le motif rogné de ses blancs", () => {
    const limit = "x".repeat(MAX_CANCELLATION_NOTE);
    expect(valid().cancelByTeam(NOW, limit, STARTS)?.note).toBe(limit);
    expect(valid().cancelByTeam(NOW, `  ${limit}  `, STARTS)?.note).toBe(limit);
    const ticket = valid();
    expect(() => ticket.cancelByTeam(NOW, `${limit}x`, STARTS)).toThrow(InvalidTicketError);
    expect(ticket.isValid).toBe(true);
  });

  it.each(["", "   ", "\n\t "])("refuse un motif vide ou blanc (%j) sans annuler", (note) => {
    const ticket = valid();
    expect(() => ticket.cancelByTeam(NOW, note, STARTS)).toThrow(InvalidTicketError);
    expect(ticket.snapshot()).toMatchObject({ state: "valid", cancelledAt: null });
  });
});

describe("Ticket — le code court, lu à voix haute à la porte", () => {
  it("refuse 9 caractères, une minuscule, et chaque caractère ambigu de l'alphabet exclu", () => {
    expect(() => Ticket.issueForRegistration(input({ code: "ABCD23456" }))).toThrow(
      InvalidTicketError,
    );
    expect(() => Ticket.issueForRegistration(input({ code: "abcd2345" }))).toThrow(
      InvalidTicketError,
    );
    for (const ambiguous of ["0", "O", "1", "I", "L"]) {
      expect(TICKET_CODE_ALPHABET).not.toContain(ambiguous);
      expect(() => Ticket.issueForRegistration(input({ code: `ABCD234${ambiguous}` }))).toThrow(
        InvalidTicketError,
      );
    }
  });

  it("relu, un code hors de l'alphabet est refusé aussi : la base n'est pas une exception", () => {
    const snapshot = valid().snapshot();
    expect(() => Ticket.restore({ ...snapshot, code: "ABCD0345" })).toThrow(InvalidTicketError);
  });
});

describe("Ticket — relire ce que la base a écrit", () => {
  it("un billet annulé sans date, ou une date sur un billet non annulé, est refusé", () => {
    const snapshot = valid().snapshot();
    expect(() => Ticket.restore({ ...snapshot, state: "cancelled" })).toThrow(InvalidTicketError);
    expect(() => Ticket.restore({ ...snapshot, cancelledAt: NOW })).toThrow(InvalidTicketError);
    const entered = used().snapshot();
    expect(() => Ticket.restore({ ...entered, cancelledAt: NOW })).toThrow(InvalidTicketError);
  });

  it("un billet entré puis relu garde son entrée, et refuse toujours de se rendre", () => {
    const reread = Ticket.restore(used().snapshot());
    expect(reread.snapshot()).toMatchObject({ firstEntryAt: ENTERED, firstEntryPassage: "p1" });
    expect(() => reread.returnByHolder(NOW, STARTS)).toThrow(TicketAlreadyUsedError);
  });
});
