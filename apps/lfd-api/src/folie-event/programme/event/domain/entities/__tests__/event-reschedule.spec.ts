import { instantToLocal } from "@lfd/contracts";

import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import { UnknownEventLineError, VenueNotSelectableError } from "../../errors/event-errors.js";
import {
  RescheduleInThePastError,
  RescheduleNeedsClosedSaleError,
  SessionAlreadyStartedError,
  VenueSharedBySessionsError,
} from "../../errors/reschedule-errors.js";
import type { Choice } from "../event-choices.js";
import type { EventStatus } from "../event-lifecycle.js";
import { DEFAULT_PAYMENT } from "../event-payment.js";
import { Event } from "../event.js";
import type { Session } from "../session-list.js";

// Les dates sont le sujet : le domaine ne lit aucune horloge, « maintenant » lui est donné.
const START = new Date("2026-03-20T21:00:00.000Z");
const END = new Date("2026-03-21T02:00:00.000Z");
const BEFORE = new Date("2026-03-10T12:00:00.000Z");
const SEEN = 4;
const S1: Session = { id: "s1", doorsAt: START, startsAt: START, endsAt: END, capacity: 500 };
const S2: Session = {
  id: "s2",
  doorsAt: END,
  startsAt: END,
  endsAt: new Date("2026-03-21T05:00:00.000Z"),
  capacity: 200,
};
const LATER = {
  day: "2026-04-03",
  startTime: "22:00",
  durationMinutes: 240,
  doorsMinutesBefore: 30,
  capacity: 400,
};
const V1: Choice = { id: "v1", legalEntityId: "arcs", inService: true };
const V2: Choice = { id: "v2", legalEntityId: "arcs", inService: true };

function event(status: EventStatus, sessions: readonly Session[] = [S1]): Event {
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
    venueId: "v1",
    themeId: null,
    sessions,
    ticketTypes: [
      {
        id: "t1",
        name: { fr: "Entrée libre" },
        priceCents: 0,
        quota: 300,
        maxPerOrder: 6,
        salesOpenAt: null,
        salesCloseAt: null,
        vatRate: null,
        floorCents: null,
        ceilingCents: null,
        hidden: false,
        steps: [],
      },
    ],
    status,
    cancellationReason: null,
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
  });
}

function reschedule(target: Event, over: Partial<{ venue: Choice | null; at: Date }> = {}) {
  return target.rescheduleSession(
    { sessionId: "s1", to: LATER, venue: over.venue === undefined ? V1 : over.venue },
    () => "s9",
    SEEN,
    over.at ?? BEFORE,
  );
}

describe("Event — reporter une séance (plan-e5, § 6.3 et q7)", () => {
  it("l'ancienne séance quitte la liste, la nouvelle la désigne, à sa date et sa jauge", () => {
    const target = event("paused");

    const move = reschedule(target);

    expect(move?.from.id).toBe("s1");
    expect(move?.to).toMatchObject({ id: "s9", capacity: 400, rescheduledFrom: "s1" });
    expect(instantToLocal(move?.to.startsAt ?? START)).toEqual({
      day: "2026-04-03",
      time: "22:00",
    });
    expect(move?.venueChanged).toBe(false);
    const persisted = target.toPersistence();
    expect(persisted.sessions.map(({ id }) => id)).toEqual(["s9"]);
    expect(persisted.version).toBe(SEEN + 1);
  });

  it("change le lieu quand la séance est la seule de l'événement", () => {
    const target = event("paused");

    expect(reschedule(target, { venue: V2 })?.venueChanged).toBe(true);
    expect(target.venueId).toBe("v2");
  });

  it("refuse de changer le lieu d'une seule séance parmi plusieurs", () => {
    expect(() => reschedule(event("paused", [S1, S2]), { venue: V2 })).toThrow(
      VenueSharedBySessionsError,
    );
    expect(reschedule(event("paused", [S1, S2]))?.to.id).toBe("s9");
  });

  it("refuse le lieu d'une autre société", () => {
    expect(() => reschedule(event("paused"), { venue: { ...V2, legalEntityId: "autre" } })).toThrow(
      VenueNotSelectableError,
    );
  });

  it("refuse tant que la vente est ouverte, ou hors ligne", () => {
    for (const status of ["published", "draft", "cancelled"] as const) {
      expect(() => reschedule(event(status))).toThrow(RescheduleNeedsClosedSaleError);
    }
  });

  it("refuse une séance commencée, et une nouvelle date passée", () => {
    expect(() => reschedule(event("paused"), { at: START })).toThrow(SessionAlreadyStartedError);
    const target = event("paused");
    expect(() =>
      target.rescheduleSession(
        { sessionId: "s1", to: { ...LATER, day: "2026-03-01" }, venue: V1 },
        () => "s9",
        SEEN,
        BEFORE,
      ),
    ).toThrow(RescheduleInThePastError);
    expect(target.version).toBe(SEEN);
  });

  it("refuse une séance inconnue, et une version dépassée", () => {
    const target = event("paused");
    expect(() =>
      target.rescheduleSession({ sessionId: "sx", to: LATER, venue: V1 }, () => "s9", SEEN, BEFORE),
    ).toThrow(UnknownEventLineError);
    expect(() =>
      target.rescheduleSession({ sessionId: "s1", to: LATER, venue: V1 }, () => "s9", 1, BEFORE),
    ).toThrow(StaleVersionError);
  });

  it("rejoué sur une séance déjà reportée, ne fait rien", () => {
    const target = event("paused");
    reschedule(target);

    expect(reschedule(target)).toBeNull();
    expect(target.version).toBe(SEEN + 1);
  });

  it("la séance reportée garde ce qu'elle remplace quand on corrige la liste ensuite", () => {
    const target = event("draft", [{ ...S1, rescheduledFrom: "s0" }]);
    target.setSessions([{ id: "s1", ...LATER }], () => "n", SEEN, {
      bySession: new Map(),
      byTicketType: new Map(),
    });
    expect(target.toPersistence().sessions[0]?.rescheduledFrom).toBe("s0");
  });
});
