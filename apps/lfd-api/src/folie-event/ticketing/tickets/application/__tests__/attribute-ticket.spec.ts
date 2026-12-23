import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import {
  Names,
  NOW,
  STARTS,
  Tickets,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { GuestDesk } from "../../../shared/application/guest-desk.js";
import {
  InvalidTicketError,
  TeamTicketNotFoundError,
  TicketAttributionMovedError,
  TicketNotAttributableError,
} from "../../domain/ticket-errors.js";
import { TicketAttendee } from "../../domain/ticket-attendee.js";
import { Ticket } from "../../domain/ticket.js";
import { AttributeTicketCommand, AttributeTicketHandler } from "../attribute-ticket.js";

const MARIE = { name: "Marie Curie", email: null };

function ticket(): Ticket {
  return Ticket.issueForRegistration({
    id: "tk1",
    code: "ABCD2345",
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    registrationId: "r1",
    holderName: "Dupont",
    holderEmail: "dupont@example.fr",
    print: {
      legalEntityName: "Les Arcs SAS",
      eventTitle: { fr: "Années 80" },
      startsAt: STARTS,
      venueName: null,
      ticketTypeName: { fr: "Entrée libre" },
      priceCents: 0,
      mention: "free",
    },
    issuedAt: NOW,
  });
}

/** Une annulation passée entre la lecture et l'écriture : la base refuse, le billet relu est annulé. */
class CancelledMeanwhile extends Tickets {
  override saveAttendee(): Promise<boolean> {
    this.rows.splice(0, 1, ticket());
    this.rows[0]?.cancelByTeam(NOW, "Doublon", STARTS);
    return Promise.resolve(false);
  }
}

/** Quelqu'un a attribué le billet entre la lecture et l'écriture. */
class AttributedMeanwhile extends Tickets {
  constructor(private readonly name: string) {
    super([]);
  }

  override saveAttendee(): Promise<boolean> {
    const other = ticket();
    other.attributeTo(TicketAttendee.of({ name: this.name, email: null }));
    this.rows.splice(0, 1, other);
    return Promise.resolve(false);
  }
}

function scene(companies: readonly string[] = ["arcs"], tickets = new Tickets([])) {
  tickets.rows.push(ticket());
  const journal = new RecordingJournal();
  const desk = new GuestDesk(new Scopes(companies), new Names(), journal, new DirectUnitOfWork());
  const handler = new AttributeTicketHandler(desk, tickets);
  const attribute = (attendee: { name: string; email: string | null } | null, id = "tk1") =>
    handler.execute(new AttributeTicketCommand(id, attendee, "staff-1"));
  return { tickets, journal, attribute };
}

describe("AttributeTicketHandler — l'équipe dit qui vient", () => {
  it("écrit le nom ; le fait le dit sans nommer personne", async () => {
    const { tickets, journal, attribute } = scene();
    await attribute(MARIE);
    expect(tickets.rows[0]?.snapshot().attendeeName).toBe("Marie Curie");
    expect(journal.facts).toMatchObject([
      {
        type: "folie_event_ticket.attributed",
        subjectId: "tk1",
        payload: { eventId: "e1", code: "ABCD2345", attributed: true },
      },
    ]);
    expect(JSON.stringify(journal.facts)).not.toMatch(/marie|dupont/iu);
  });

  it("refait, ne s'inscrit qu'une fois ; retirer s'inscrit", async () => {
    const { journal, attribute } = scene();
    await attribute(MARIE);
    await attribute(MARIE);
    await attribute(null);
    expect(journal.facts.map(({ payload }) => payload)).toMatchObject([
      { attributed: true },
      { attributed: false },
    ]);
  });

  it("404 pour un billet inconnu ou hors du mur ; 400 pour un nom vide", async () => {
    await expect(scene().attribute(MARIE, "tk9")).rejects.toThrow(TeamTicketNotFoundError);
    await expect(scene(["isere"]).attribute(MARIE)).rejects.toThrow(TeamTicketNotFoundError);
    await expect(scene().attribute({ name: " ", email: null })).rejects.toThrow(InvalidTicketError);
  });

  it("annulé pendant le geste : refusé, rien ne s'inscrit", async () => {
    const { journal, attribute } = scene(["arcs"], new CancelledMeanwhile([]));
    await expect(attribute(MARIE)).rejects.toThrow(TicketNotAttributableError);
    expect(journal.facts).toEqual([]);
  });

  /** Deux personnes sous un même numéro : la seconde hériterait des allergies de la première. */
  it("attribué à un autre pendant le geste : refusé ; à la même personne, rien à refaire", async () => {
    const crossed = scene(["arcs"], new AttributedMeanwhile("Paul"));
    await expect(crossed.attribute(MARIE)).rejects.toThrow(TicketAttributionMovedError);
    const twice = scene(["arcs"], new AttributedMeanwhile("Marie Curie"));
    await twice.attribute(MARIE);
    expect([...crossed.journal.facts, ...twice.journal.facts]).toEqual([]);
  });
});
