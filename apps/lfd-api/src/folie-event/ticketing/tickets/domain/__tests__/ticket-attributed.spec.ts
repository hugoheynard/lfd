import { TicketAttendee } from "../ticket-attendee.js";
import {
  InvalidTicketError,
  TicketNotAttributableError,
  TicketNotAttributedError,
} from "../ticket-errors.js";
import { Ticket } from "../ticket.js";

const NOW = new Date("2030-01-01T10:00:00.000Z");
const STARTS = new Date("2030-01-10T21:00:00.000Z");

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

const marie = () => TicketAttendee.of({ name: "  Marie   Curie ", email: "Marie@Example.FR" });

describe("Ticket — qui vient avec un billet", () => {
  it("naît non attribué, puis porte le nom à côté de l'acheteur, qui ne change pas", () => {
    const one = ticket();
    expect(one.snapshot()).toMatchObject({ attendeeName: null, attendeeEmail: null });
    expect(one.attributeTo(marie())).toBe(true);
    expect(one.snapshot()).toMatchObject({
      attendeeName: "Marie Curie",
      attendeeEmail: "marie@example.fr",
      holderName: "Dupont",
      holderEmail: "dupont@example.fr",
    });
  });

  it("la même personne ne change rien ; une autre adresse, si ; `null` retire tout", () => {
    const one = ticket();
    expect(one.attributeTo(null)).toBe(false);
    one.attributeTo(marie());
    expect(one.attributeTo(marie())).toBe(false);
    expect(one.attributeTo(TicketAttendee.of({ name: "Marie Curie", email: null }))).toBe(true);
    expect(one.attributeTo(null)).toBe(true);
    expect(one.snapshot()).toMatchObject({ attendeeName: null, attendeeEmail: null });
  });

  it("un billet annulé ou entré ne s'attribue plus, et le refus dit lequel", () => {
    const cancelled = ticket();
    cancelled.cancelByTeam(NOW, "Doublon", STARTS);
    expect(() => cancelled.attributeTo(marie())).toThrow(TicketNotAttributableError);
    expect(() => cancelled.attributeTo(marie())).toThrow(/annulé/u);
    const used = ticket();
    used.markEntered(NOW, "p1");
    expect(() => used.attributeTo(null)).toThrow(/déjà entré/u);
  });

  it("un report garde l'attribution sur le billet neuf", () => {
    const one = ticket();
    one.attributeTo(marie());
    const next = one.rescheduleTo(
      { id: "tk2", code: "ABCD2346", sessionId: "s2", startsAt: STARTS, venueName: null },
      NOW,
    );
    expect(next?.snapshot()).toMatchObject({
      attendeeName: "Marie Curie",
      attendeeEmail: "marie@example.fr",
    });
  });
});

describe("Ticket — le numéro de personne", () => {
  const rev = (one: Ticket) => one.snapshot().attendeeRev;
  const homonym = () => TicketAttendee.of({ name: "Marie Curie", email: "autre@example.fr" });

  it("avance quand une autre personne vient, vers et depuis « personne », homonyme comprise", () => {
    const one = ticket();
    expect(rev(one)).toBe(0);
    one.attributeTo(marie());
    expect(rev(one)).toBe(1);
    one.attributeTo(marie());
    expect(rev(one)).toBe(1);
    one.attributeTo(homonym());
    expect(rev(one)).toBe(2);
    one.attributeTo(null);
    expect(rev(one)).toBe(3);
  });

  /** Régression : une autre « Marie » sans adresse héritait des allergies de la première. */
  it("une autre personne du même nom, sans adresse, avance le numéro et tue le lien", () => {
    const one = ticket();
    const unknown = () => TicketAttendee.of({ name: "Marie", email: null });
    one.attributeTo(unknown());
    one.renewGuestLink();
    expect(one.attributeTo(unknown())).toBe(false);
    expect(one.attributeTo(unknown(), false)).toBe(true);
    expect(one.snapshot()).toMatchObject({
      attendeeName: "Marie",
      attendeeRev: 2,
      guestLinkRev: 3,
    });
  });

  it("« une autre personne » sans nom, sur un billet sans nom, ne change rien", () => {
    expect(ticket().attributeTo(null, false)).toBe(false);
  });

  it("ne bouge pas quand on corrige un nom", () => {
    const one = ticket();
    one.attributeTo(marie());
    const fixed = TicketAttendee.of({ name: "Maria Curie", email: "marie@example.fr" });
    expect(one.attributeTo(fixed, true)).toBe(true);
    expect(one.snapshot()).toMatchObject({ attendeeName: "Maria Curie", attendeeRev: 1 });
  });

  it("on ne corrige ni le nom de personne, ni par une absence de nom", () => {
    const one = ticket();
    expect(() => one.attributeTo(marie(), true)).toThrow(TicketNotAttributedError);
    one.attributeTo(marie());
    expect(() => one.attributeTo(null, true)).toThrow(InvalidTicketError);
  });

  it("un billet réémis par un report garde le numéro", () => {
    const one = ticket();
    one.attributeTo(marie());
    one.attributeTo(homonym());
    const next = one.rescheduleTo(
      { id: "tk2", code: "ABCD2346", sessionId: "s2", startsAt: STARTS, venueName: null },
      NOW,
    );
    expect(next?.snapshot().attendeeRev).toBe(2);
  });
});

describe("Ticket — le lien du convive", () => {
  const numbers = (one: Ticket) => {
    const { attendeeRev, guestLinkRev } = one.snapshot();
    return [attendeeRev, guestLinkRev];
  };

  it("en refaire un avance son numéro, et lui seul", () => {
    const one = ticket();
    expect([one.renewGuestLink(), one.renewGuestLink()]).toEqual([1, 2]);
    expect(numbers(one)).toEqual([0, 2]);
  });

  /** Sans cela, l'ancien convive répondrait encore à la place du nouveau. */
  it("une autre personne tue le lien de la précédente ; un nom corrigé, non", () => {
    const one = ticket();
    one.attributeTo(marie());
    one.renewGuestLink();
    one.attributeTo(TicketAttendee.of({ name: "Maria Curie", email: "marie@example.fr" }), true);
    expect(numbers(one)).toEqual([1, 2]);
    one.attributeTo(TicketAttendee.of({ name: "Paul", email: null }));
    expect(numbers(one)).toEqual([2, 3]);
  });

  it("le convive se nomme lui-même : la même personne, même la première fois", () => {
    const one = ticket();
    one.renewGuestLink();
    expect(one.nameItself(marie())).toBe(true);
    expect(one.nameItself(marie())).toBe(false);
    expect(numbers(one)).toEqual([0, 1]);
    expect(one.snapshot()).toMatchObject({ attendeeName: "Marie Curie", attendeeEmail: null });
  });

  it("un billet annulé n'a plus de lien, ni de nom à écrire", () => {
    const one = ticket();
    one.cancelByTeam(NOW, "Doublon", STARTS);
    expect(() => one.renewGuestLink()).toThrow(TicketNotAttributableError);
    expect(() => one.nameItself(marie())).toThrow(TicketNotAttributableError);
  });
});

describe("TicketAttendee", () => {
  it.each([
    ["un nom vide", { name: "  ", email: null }],
    ["un nom trop long", { name: "a".repeat(121), email: null }],
    ["une adresse illisible", { name: "Marie", email: "marie" }],
    ["une adresse vide", { name: "Marie", email: "" }],
  ])("refuse %s", (_case, input) => {
    expect(() => TicketAttendee.of(input)).toThrow(InvalidTicketError);
  });
});
