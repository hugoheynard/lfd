import { CANNOT_SELL } from "./sale-readiness-fixtures.js";
import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import {
  DraftRequiredError,
  EventMustStayPublishableError,
  EventNotEditableError,
  EventNotPublishableError,
  IllegalEventTransitionError,
  InvalidCancellationReasonError,
} from "../../errors/event-errors.js";
import { Event, type EventSnapshot } from "../event.js";
import type { EventStatus, EventTransition } from "../event-lifecycle.js";
import type { PublicationConditions } from "../publishability.js";
import { NO_SEATS_IN_USE } from "../seats-in-use.js";
import { DEFAULT_PAYMENT } from "../event-payment.js";

// Les dates sont le sujet : elles ne se comparent qu'entre elles, jamais à l'horloge.
const BEFORE = new Date("2026-03-01T10:00:00.000Z");
const START = new Date("2026-03-20T21:00:00.000Z");
const END = new Date("2026-03-21T02:00:00.000Z");
const READY: PublicationConditions = {
  now: BEFORE,
  companyInService: true,
  sellerCannotInvoice: [],
  salesTermsPublished: true,
  venueInService: true,
  cardAccountsReady: [],
};
const VENUE = { id: "v1", legalEntityId: "arcs", inService: true };
const SEEN = 4;

const TICKET = {
  id: "t1",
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
};
const TICKET_INPUT = { ...TICKET };
const SESSION = { id: "s1", doorsAt: START, startsAt: START, endsAt: END, capacity: 500 };

function event(status: EventStatus, over: Partial<EventSnapshot> = {}): Event {
  return Event.rehydrate({
    id: "e1",
    number: "EV-2026-0042",
    legalEntityId: "arcs",
    title: { fr: "Années 80" },
    text: null,
    posterUrl: "affiche.png",
    posterColor: null,
    minimumAge: null,
    entryConditions: null,
    needsSeatingPlan: false,
    sellsAfterStart: false,
    slug: "annees-80",
    opensAt: null,
    venueId: VENUE.id,
    themeId: null,
    sessions: [SESSION],
    ticketTypes: [TICKET],
    status,
    cancellationReason: status === "cancelled" ? "Neige" : null,
    archiveReason: null,
    origin: null,
    payment: DEFAULT_PAYMENT,
    offerQuota: null,
    offerQuotaPerStaff: null,
    buyerRefundHoursBefore: null,
    transferAllowed: true,
    transferInvitations: false,
    resale: { price: null, opens: "sold_out", closesMinutesBefore: 120, feeCents: 0 },
    reportsToSibil: false,
    featured: false,
    soldOut: false,
    partnerLogos: [],
    version: SEEN,
    ...over,
  });
}
const INPUT = {
  title: { fr: "Années 80" },
  text: null,
  posterUrl: "affiche.png",
  posterColor: null,
  slug: "annees-80",
  opensAt: null,
};

const GESTURES: Readonly<Record<EventTransition, (target: Event, seen: number) => unknown>> = {
  publish: (target, seen) => target.publish(READY, seen),
  withdraw: (target, seen) => target.withdraw(seen, NO_SEATS_IN_USE),
  pause: (target, seen) => target.pause(seen),
  resume: (target, seen) => target.resume(READY, seen),
  cancel: (target, seen) => target.cancel("Tempête", seen),
  archive: (target, seen) => target.archive(seen),
  restore: (target, seen) => target.restore(seen),
};
const REFUSED = "refusé";
const NOTHING = "rien";

/** Chaque geste depuis chaque état : où il mène, « rien » s'il est déjà fait, ou son refus. */
const TABLE: Readonly<Record<EventTransition, Readonly<Record<EventStatus, string>>>> = {
  publish: {
    draft: "published",
    published: NOTHING,
    paused: REFUSED,
    cancelled: REFUSED,
    archived: REFUSED,
  },
  withdraw: {
    draft: NOTHING,
    published: "draft",
    paused: "draft",
    cancelled: REFUSED,
    archived: REFUSED,
  },
  pause: {
    draft: REFUSED,
    published: "paused",
    paused: NOTHING,
    cancelled: REFUSED,
    archived: REFUSED,
  },
  resume: {
    draft: REFUSED,
    published: NOTHING,
    paused: "published",
    cancelled: REFUSED,
    archived: REFUSED,
  },
  cancel: {
    draft: REFUSED,
    published: "cancelled",
    paused: "cancelled",
    cancelled: REFUSED,
    archived: REFUSED,
  },
  archive: {
    draft: "archived",
    published: REFUSED,
    paused: REFUSED,
    cancelled: REFUSED,
    archived: NOTHING,
  },
  restore: {
    draft: NOTHING,
    published: REFUSED,
    paused: REFUSED,
    cancelled: REFUSED,
    archived: "draft",
  },
};
const TRANSITIONS: readonly EventTransition[] = [
  "publish",
  "withdraw",
  "pause",
  "resume",
  "cancel",
  "archive",
  "restore",
];
const STATUSES: readonly EventStatus[] = ["draft", "published", "paused", "cancelled", "archived"];
const CASES = TRANSITIONS.flatMap((gesture) =>
  STATUSES.map((from) => [gesture, from, TABLE[gesture][from]] as const),
);

describe("Event — les passages d'un état à l'autre", () => {
  it.each(CASES)("%s depuis %s : %s", (gesture, from, expected) => {
    const target = event(from);
    const act = () => GESTURES[gesture](target, SEEN);
    if (expected === REFUSED) {
      expect(act).toThrow(IllegalEventTransitionError);
      expect(target.toPersistence()).toMatchObject({ status: from, version: SEEN });
      return;
    }
    const done = act();
    const after = target.toPersistence();
    if (expected === NOTHING) {
      expect(done).toBe(false);
      expect(after).toMatchObject({ status: from, version: SEEN });
    } else {
      expect(done).toBeTruthy();
      expect(after).toMatchObject({ status: expected, version: SEEN + 1 });
    }
  });

  it("une version dépassée est refusée, sauf si l'état demandé est déjà en place", () => {
    expect(() => event("draft").publish(READY, SEEN - 1)).toThrow(StaleVersionError);
    expect(event("published").publish(READY, SEEN - 1)).toBe(false);
  });

  it("l'annulation exige un motif, et rejouée avec le même ne fait rien", () => {
    const target = event("paused");
    expect(() => target.cancel("  ", SEEN)).toThrow(InvalidCancellationReasonError);
    expect(() => target.cancel("x".repeat(501), SEEN)).toThrow(InvalidCancellationReasonError);
    expect(target.cancel("  Tempête ", SEEN)).toBe("Tempête");
    expect(target.toPersistence()).toMatchObject({ cancellationReason: "Tempête" });
    expect(target.cancel("Tempête", SEEN)).toBeNull();
  });

  it("la copie d'un événement annulé est un brouillon, sans son motif", () => {
    const copy = event("cancelled").copyFor(
      { id: "e2", number: "EV-2026-0043", legalEntityId: "arcs" },
      { day: "2026-04-03", slug: "copie", nextId: () => "n" },
      { venue: VENUE, theme: null },
    );
    expect(copy.toPersistence()).toMatchObject({ status: "draft", cancellationReason: null });
  });
});

describe("Event — ce qu'il faut pour être en ligne", () => {
  it("dit tous les manques d'un coup", () => {
    const empty = event("draft", { venueId: null, posterUrl: null, sessions: [], ticketTypes: [] });
    const act = () => empty.publish({ ...READY, companyInService: false }, SEEN);
    expect(act).toThrow(EventNotPublishableError);
    for (const missing of [/société/u, /un lieu/u, /une séance/u, /un tarif/u, /une affiche/u]) {
      expect(act).toThrow(missing);
    }
  });

  it.each([
    ["un tarif payant", { ticketTypes: [{ ...TICKET, priceCents: 1 }] }, {}, /Entrée libre/u],
    ["un lieu archivé", {}, { venueInService: false }, /lieu en service/u],
    ["une soirée déjà commencée", {}, { now: START }, /séance à venir/u],
  ])("refuse %s, à la publication comme à la reprise", (_, over, conditions, message) => {
    const now = { ...READY, ...conditions };
    expect(() => event("draft", over).publish(now, SEEN)).toThrow(message);
    expect(() => event("paused", over).resume(now, SEEN)).toThrow(message);
  });

  it("publié en gratuit, il ne passe pas en payant, ni ne perd son affiche ou ses tarifs", () => {
    for (const status of ["published", "paused"] as const) {
      const target = event(status);
      const next = () => "n";
      const paid = [{ ...TICKET_INPUT, priceCents: 2500 }];
      expect(() => target.setTicketTypes(paid, next, SEEN, NO_SEATS_IN_USE, CANNOT_SELL)).toThrow(
        EventMustStayPublishableError,
      );
      expect(() => target.setTicketTypes([], next, SEEN, NO_SEATS_IN_USE, CANNOT_SELL)).toThrow(
        EventMustStayPublishableError,
      );
      const choices = { venue: VENUE, theme: null };
      expect(() => target.correct({ ...INPUT, posterUrl: null }, choices, SEEN)).toThrow(
        EventMustStayPublishableError,
      );
      expect(target.toPersistence()).toMatchObject({ version: SEEN, posterUrl: "affiche.png" });
    }
  });

  it("en ligne, les textes et les tarifs changent, pas le lieu ni les séances", () => {
    const target = event("published");
    const choices = { venue: VENUE, theme: null };
    expect(target.correct({ ...INPUT, text: { fr: "Venez" } }, choices, SEEN)).not.toBeNull();
    const quota = [{ ...TICKET_INPUT, quota: 200 }];
    expect(
      target.setTicketTypes(quota, () => "n", SEEN + 1, NO_SEATS_IN_USE, CANNOT_SELL),
    ).not.toBeNull();
    const seen = SEEN + 2;
    const moved = { venue: { ...VENUE, id: "v2" }, theme: null };
    expect(() => target.correct({ ...INPUT, text: { fr: "Venez" } }, moved, seen)).toThrow(
      DraftRequiredError,
    );
    expect(() => target.setSessions([], () => "n", seen, NO_SEATS_IN_USE)).toThrow(
      DraftRequiredError,
    );
  });

  it("annulé ou archivé, plus rien ne change", () => {
    for (const status of ["cancelled", "archived"] as const) {
      expect(() =>
        event(status).setTicketTypes([], () => "n", SEEN, NO_SEATS_IN_USE, CANNOT_SELL),
      ).toThrow(EventNotEditableError);
    }
  });
});
