import { Event } from "../../../../event/domain/entities/event.js";
import type { EventContent } from "../../../../event/domain/entities/event-content.js";
import type { EventStatus } from "../../../../event/domain/entities/event-lifecycle.js";
import { effectsOnDates, type CalendarChange } from "../effects-on-dates.js";
import type { PlannedDay } from "../recurring-calendar.js";
import { DEFAULT_PAYMENT } from "../../../../event/domain/entities/event-payment.js";

/**
 * Le tableau 5.5 (`plan-e1.md`), colonnes « modifier » et « raccourcir ».
 * « Aujourd'hui » est donné : ces dates ne se comparent qu'entre elles.
 */
const TODAY = "2026-12-10";
const DAY = "2026-12-17";
const START = new Date("2026-12-17T17:00:00.000Z");
const END = new Date("2026-12-17T21:00:00.000Z");

const planned = (day: string, themeId: string | null = null, slotId = "soir"): PlannedDay => ({
  slotId,
  day,
  startTime: "18:00",
  added: false,
  skipped: false,
  themeId,
  themeImposed: false,
});
const content = (capacity: number): EventContent => ({
  details: {
    title: { fr: "Les jeudis" },
    text: null,
    posterUrl: null,
    posterColor: null,
    minimumAge: null,
    entryConditions: null,
    needsSeatingPlan: false,
    sellsAfterStart: false,
    slug: "les-jeudis",
    opensAt: null,
    venueId: "v1",
    themeId: null,
  },
  sessions: [{ id: "s", doorsAt: START, startsAt: START, endsAt: END, capacity }],
  ticketTypes: [],
  payment: DEFAULT_PAYMENT,
});
function date(status: EventStatus, { handEdited = false, day = DAY } = {}): Event {
  const born = Event.dateOf(
    { id: "e1", number: "EV-2026-0001", legalEntityId: "arcs" },
    { recurringEventId: "r1", slotId: "soir", day },
    content(500),
  );
  return Event.rehydrate({
    ...born.toPersistence(),
    status,
    cancellationReason: status === "cancelled" ? "Neige" : null,
    archiveReason: status === "archived" ? "skipped" : null,
    origin: { recurringEventId: "r1", slotId: "soir", day, handEdited },
    version: 3,
  });
}
const STAYS: CalendarChange = {
  before: [planned(DAY)],
  after: [planned(DAY)],
  recopied: () => true,
  today: TODAY,
};
const LEAVES: CalendarChange = { ...STAYS, after: [], recopied: () => false };
const effectOf = (event: Event, change: CalendarChange, capacity = 700) =>
  effectsOnDates([event], change, () => content(capacity)).map(({ effect, seenVersion }) => ({
    ...effect,
    seenVersion,
  }));

describe("Ce qu'un changement fait à chaque date", () => {
  it("un réglage change : l'intacte suit, les autres gardent ce qu'elles disent", () => {
    const intact = date("draft");
    expect(effectOf(intact, STAYS)).toEqual([{ kind: "updated", seenVersion: 3 }]);
    expect(intact.toPersistence()).toMatchObject({ version: 4, sessions: [{ capacity: 700 }] });
    expect(effectOf(date("draft", { handEdited: true }), STAYS)).toEqual([
      { kind: "kept", reason: "hand_edited", seenVersion: 3 },
    ]);
    for (const status of ["published", "paused", "cancelled"] as const) {
      expect(effectOf(date(status), STAYS)).toEqual([
        { kind: "kept", reason: status, seenVersion: 3 },
      ]);
    }
  });

  it("le jour sort du calendrier : l'intacte s'écarte, la retouchée et la publiée bloquent", () => {
    const intact = date("draft");
    expect(effectOf(intact, LEAVES)).toEqual([{ kind: "set_aside", seenVersion: 3 }]);
    expect(intact.archiveReason).toBe("out_of_period");
    for (const event of [
      date("draft", { handEdited: true }),
      date("published"),
      date("paused", { handEdited: true }),
    ]) {
      expect(effectOf(event, LEAVES)).toMatchObject([{ kind: "blocking" }]);
      expect(event.version).toBe(3);
    }
    expect(effectOf(date("cancelled"), LEAVES)).toMatchObject([{ kind: "kept" }]);
  });

  it("ne dit rien d'une date passée, écartée, ou que rien ne concerne", () => {
    for (const event of [
      date("published", { day: TODAY }),
      date("draft", { day: "2026-12-03" }),
      date("archived"),
    ]) {
      expect(effectOf(event, LEAVES)).toEqual([]);
      expect(effectOf(event, STAYS)).toEqual([]);
    }
    expect(effectOf(date("draft"), STAYS, 500)).toEqual([]);
    const longer = {
      ...STAYS,
      recopied: () => false,
      after: [planned(DAY), planned("2026-12-24")],
    };
    expect(effectOf(date("published"), longer)).toEqual([]);
  });

  it("une rotation changée ne concerne que les jours dont le thème change", () => {
    const rotation = { ...STAYS, recopied: () => false, before: [planned(DAY, "A")] };
    expect(effectOf(date("published"), { ...rotation, after: [planned(DAY, "A")] })).toEqual([]);
    expect(effectOf(date("published"), { ...rotation, after: [planned(DAY, "B")] })).toMatchObject([
      { kind: "kept" },
    ]);
  });

  it("un autre créneau du même jour ne touche pas à cette date", () => {
    const other = { ...STAYS, recopied: (slotId: string) => slotId === "matin" };
    expect(effectOf(date("draft"), other)).toEqual([]);
    expect(effectOf(date("published"), other)).toEqual([]);
    // Le créneau du soir retiré, celui du matin garde le jour : la date du soir sort quand même.
    const removed = { ...LEAVES, after: [planned(DAY, null, "matin")] };
    expect(effectOf(date("draft"), removed)).toMatchObject([{ kind: "set_aside" }]);
    expect(effectOf(date("published"), removed)).toMatchObject([{ kind: "blocking" }]);
  });
});
