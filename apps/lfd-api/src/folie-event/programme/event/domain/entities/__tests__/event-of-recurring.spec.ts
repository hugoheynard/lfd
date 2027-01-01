import { CANNOT_SELL } from "./sale-readiness-fixtures.js";
import {
  DateNotRewritableError,
  DateOfRecurringEventError,
  HandEditedDateError,
} from "../../errors/event-errors.js";
import { Event } from "../event.js";
import type { EventContent } from "../event-content.js";
import type { EventStatus } from "../event-lifecycle.js";
import { NO_SEATS_IN_USE } from "../seats-in-use.js";
import { DEFAULT_PAYMENT } from "../event-payment.js";

/**
 * Les cases du tableau 5.5 (`plan-e1.md`) qui se jouent sur la date. Les dates
 * ne se comparent qu'entre elles.
 */
const START = new Date("2026-12-17T17:00:00.000Z");
const END = new Date("2026-12-17T21:00:00.000Z");
const ORIGIN = { recurringEventId: "r1", slotId: "s1", day: "2026-12-17" };
const DISCO = { themeId: "disco", posterUrl: "disco.png", text: { fr: "Venez en disco" } };
const KEEP = { evenIfEdited: false };
const FORCE = { evenIfEdited: true };

function content(prefix: string, capacity = 500): EventContent {
  return {
    details: {
      title: { fr: "Les jeudis" },
      text: null,
      posterUrl: "jeudi.png",
      posterColor: null,
      minimumAge: null,
      entryConditions: null,
      needsSeatingPlan: false,
      sellsAfterStart: false,
      slug: `${prefix}-slug`,
      opensAt: null,
      venueId: "v1",
      themeId: null,
    },
    sessions: [{ id: `${prefix}-s`, doorsAt: START, startsAt: START, endsAt: END, capacity }],
    ticketTypes: [
      {
        id: `${prefix}-t`,
        name: { fr: "Entrée libre" },
        priceCents: 0,
        quota: null,
        maxPerOrder: 6,
        salesOpenAt: null,
        salesCloseAt: null,
        vatRate: null,
        floorCents: null,
        ceilingCents: null,
        hidden: false,
        steps: [],
        templateId: "tpl",
      },
    ],
    payment: DEFAULT_PAYMENT,
  };
}
const IDENTITY = { id: "e1", number: "EV-2026-0042", legalEntityId: "arcs" };
const date = () => Event.dateOf(IDENTITY, ORIGIN, content("a"));
const held = (status: EventStatus) =>
  Event.rehydrate({
    ...date().toPersistence(),
    status,
    cancellationReason: status === "cancelled" ? "Neige" : null,
  });
const CHOICES = { venue: { id: "v1", legalEntityId: "arcs", inService: true }, theme: null };
const correction = (event: Event, over: object) => {
  const { title, text, posterUrl, slug, version } = event.toPersistence();
  event.correct({ title, text, posterUrl, slug, opensAt: null, ...over }, CHOICES, version);
};
function edited(): Event {
  const event = date();
  correction(event, { text: { fr: "Spécial Noël" } });
  return event;
}

describe("Event — une date de rendez-vous", () => {
  it("n'est retouchée que si un réglage copié change : l'adresse seule ne compte pas", () => {
    const event = date();
    correction(event, { slug: "autre-adresse" });
    expect(event.toPersistence().origin?.handEdited).toBe(false);
    expect(edited().toPersistence().origin?.handEdited).toBe(true);
    const lines = date();
    lines.setTicketTypes([], () => "n", 1, NO_SEATS_IN_USE, CANNOT_SELL);
    expect(lines.toPersistence().origin?.handEdited).toBe(true);
  });

  it("sautée : intacte, elle est écartée ; retouchée, il faut le confirmer", () => {
    const event = date();
    event.setAside("skipped", KEEP);
    expect(event.toPersistence()).toMatchObject({ status: "archived", archiveReason: "skipped" });
    const touched = edited();
    expect(() => {
      touched.setAside("skipped", KEEP);
    }).toThrow(HandEditedDateError);
    touched.setAside("skipped", FORCE);
    expect(touched.toPersistence()).toMatchObject({
      status: "archived",
      text: { fr: "Spécial Noël" },
    });
  });

  it.each<EventStatus>(["published", "paused", "cancelled"])(
    "%s, elle ne se saute pas et ne change pas de thème",
    (status) => {
      expect(() => {
        held(status).setAside("skipped", FORCE);
      }).toThrow(DateNotRewritableError);
      expect(() => held(status).takeTheme(DISCO, FORCE)).toThrow(DateNotRewritableError);
    },
  );

  it("reprise : la même, aux réglages du moment, ses identifiants et son adresse gardés", () => {
    const event = date();
    event.setAside("skipped", KEEP);
    event.bringBack(content("b", 700));
    expect(event.toPersistence()).toMatchObject({
      ...IDENTITY,
      status: "draft",
      archiveReason: null,
      slug: "a-slug",
      sessions: [{ id: "a-s", capacity: 700 }],
      ticketTypes: [{ id: "a-t" }],
    });
  });

  it("sa couleur ne l'en détache pas, et le rendez-vous la lui laisse", () => {
    const event = date();
    correction(event, { posterColor: "#2350ff" });
    expect(event.toPersistence().origin?.handEdited).toBe(false);
    expect(event.rewrite(content("b", 700))).toBe(true);
    expect(event.toPersistence()).toMatchObject({
      posterColor: "#2350ff",
      sessions: [{ capacity: 700 }],
    });
    // Rejoué, il ne voit plus rien à changer : la couleur ne compte pas comme un écart.
    expect(event.rewrite(content("c", 700))).toBe(false);
  });

  it("reprise après une retouche : elle revient telle quelle", () => {
    const event = edited();
    event.setAside("skipped", FORCE);
    event.bringBack(content("b", 700));
    expect(event.toPersistence()).toMatchObject({
      text: { fr: "Spécial Noël" },
      sessions: [{ capacity: 500 }],
    });
  });

  it("prend le thème du jour si elle est intacte ; retouchée, seulement sur demande", () => {
    const event = date();
    expect(event.takeTheme(DISCO, KEEP)).toBe(true);
    expect(event.takeTheme(DISCO, KEEP)).toBe(false);
    expect(event.toPersistence()).toMatchObject({ ...DISCO, origin: { handEdited: false } });
    const touched = edited();
    expect(touched.takeTheme(DISCO, KEEP)).toBe(false);
    expect(touched.toPersistence().text).toEqual({ fr: "Spécial Noël" });
    expect(touched.takeTheme(DISCO, FORCE)).toBe(true);
    expect(touched.toPersistence()).toMatchObject({ ...DISCO, origin: { handEdited: true } });
  });

  it("ne s'archive ni ne se restaure hors de son calendrier ; sa copie est isolée", () => {
    expect(() => date().archive(1)).toThrow(DateOfRecurringEventError);
    const event = date();
    event.setAside("skipped", KEEP);
    expect(() => event.restore(2)).toThrow(DateOfRecurringEventError);
    const copy = date().copyFor(
      { ...IDENTITY, id: "e2" },
      { day: "2026-12-19", slug: "copie", nextId: () => "n" },
      CHOICES,
    );
    expect(copy.toPersistence().origin).toBeNull();
  });
});
