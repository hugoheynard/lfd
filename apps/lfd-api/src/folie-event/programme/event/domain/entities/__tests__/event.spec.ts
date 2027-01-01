import { CANNOT_SELL } from "./sale-readiness-fixtures.js";
import { instantToLocal } from "@lfd/contracts";

import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import {
  CopyDayRequiredError,
  EventNotEditableError,
  InvalidSessionError,
  InvalidTicketTypeError,
  NonexistentLocalTimeError,
  QuotaAboveCapacityError,
  ThemeNotSelectableError,
  UnknownEventLineError,
  VenueNotSelectableError,
} from "../../errors/event-errors.js";
import type { Choice } from "../event-choices.js";
import { Event } from "../event.js";
import type { EventDetailsInput } from "../event-details.js";
import type { SessionInput } from "../session-list.js";
import type { TicketTypeInput } from "../ticket-type-list.js";
import { NO_SEATS_IN_USE } from "../seats-in-use.js";

// Les dates sont le sujet : elles ne se comparent qu'entre elles, jamais à l'horloge.
const DAY = "2026-03-20";
const DST_NIGHT = "2026-03-29";

const IDENTITY = { id: "e1", number: "EV-2026-0042", legalEntityId: "arcs" };
const INPUT: EventDetailsInput = {
  title: { fr: "Années 80" },
  text: null,
  posterUrl: null,
  posterColor: null,
  slug: "annees-80",
  opensAt: null,
};
const NONE = { venue: null, theme: null };
const choice = (over: Partial<Choice> = {}): Choice => ({
  id: "c1",
  legalEntityId: "arcs",
  inService: true,
  ...over,
});
const session = (over: Partial<SessionInput> = {}): SessionInput => ({
  day: DAY,
  startTime: "22:00",
  durationMinutes: 300,
  doorsMinutesBefore: 30,
  capacity: 500,
  ...over,
});
const ticket = (over: Partial<TicketTypeInput> = {}): TicketTypeInput => ({
  name: { fr: "Plein tarif" },
  priceCents: 2500,
  quota: null,
  maxPerOrder: 6,
  salesOpenAt: null,
  salesCloseAt: null,
  ...over,
});

function ids(prefix = "n") {
  let rank = 0;
  return () => `${prefix}${String((rank += 1))}`;
}
const draft = () => Event.draft(IDENTITY, INPUT, NONE);

describe("Event — la fiche", () => {
  it("dit ce qui a changé ; rejouée, rien ; dépassée, refusée", () => {
    const event = draft();
    const next = { ...INPUT, title: { fr: "Années 90" } };
    expect(event.correct(next, NONE, 1)).toEqual({
      title: { from: { fr: "Années 80" }, to: { fr: "Années 90" } },
    });
    expect(event.correct(next, NONE, 1)).toBeNull();
    expect(() => event.correct(INPUT, NONE, 1)).toThrow(StaleVersionError);
  });

  it("refuse un lieu ou un thème d'une autre société, ou archivé", () => {
    const refuse = (choices: { venue?: Choice; theme?: Choice }) => () =>
      draft().correct(INPUT, { ...NONE, ...choices }, 1);
    expect(refuse({ venue: choice({ legalEntityId: "isere" }) })).toThrow(VenueNotSelectableError);
    expect(refuse({ venue: choice({ inService: false }) })).toThrow(VenueNotSelectableError);
    expect(refuse({ theme: choice({ legalEntityId: "isere" }) })).toThrow(ThemeNotSelectableError);
    expect(refuse({ theme: choice({ inService: false }) })).toThrow(ThemeNotSelectableError);
  });

  it("garde un lieu archivé depuis : la fiche se corrige sans le changer", () => {
    const event = draft();
    event.correct(INPUT, { venue: choice(), theme: null }, 1);
    const archived = { venue: choice({ inService: false }), theme: null };
    expect(event.correct({ ...INPUT, text: { fr: "Disco" } }, archived, 2)).toHaveProperty("text");
  });

  it("hors brouillon, rien ne se modifie, mais l'affiche suit la médiathèque", () => {
    const row = {
      ...draft().toPersistence(),
      posterUrl: "old",
      posterColor: null,
      status: "cancelled" as const,
      cancellationReason: "Neige",
    };
    const event = Event.rehydrate(row);
    expect(() => event.correct(INPUT, NONE, 1)).toThrow(EventNotEditableError);
    expect(() => event.setSessions([session()], ids(), 1, NO_SEATS_IN_USE)).toThrow(
      EventNotEditableError,
    );
    expect(event.repointImage("old", "new")).toBe(true);
  });
});

describe("Event — les séances", () => {
  it("calcule les instants depuis l'heure de Paris, la durée et les portes", () => {
    const event = draft();
    event.setSessions(
      [session({ startTime: "00:30", doorsMinutesBefore: 60 })],
      ids(),
      1,
      NO_SEATS_IN_USE,
    );
    const [saved] = event.toPersistence().sessions;
    expect(saved?.doorsAt && instantToLocal(saved.doorsAt)).toEqual({
      day: "2026-03-19",
      time: "23:30",
    });
    expect(saved?.endsAt && instantToLocal(saved.endsAt)).toEqual({ day: DAY, time: "05:30" });
  });

  it("garde les identifiants, range par date, et archive ce qui manque", () => {
    const event = draft();
    event.setSessions([session(), session({ day: "2026-03-21" })], ids(), 1, NO_SEATS_IN_USE);
    const changes = event.setSessions(
      [session({ id: "n2", day: "2026-03-21", capacity: 600 }), session({ day: "2026-03-19" })],
      ids("m"),
      2,
      NO_SEATS_IN_USE,
    );
    expect(event.toPersistence().sessions.map(({ id }) => id)).toEqual(["m1", "n2"]);
    expect(changes?.added).toHaveLength(1);
    expect(changes?.changed[0]).toContain("500 places → 2026-03-21 22:00");
    expect(changes?.archived).toEqual([
      "2026-03-20 22:00, 300 min, portes 30 min avant, 500 places",
    ]);
  });

  it("un envoi rejoué avec une séance neuve ne la double pas", () => {
    const event = draft();
    event.setSessions([session()], ids(), 1, NO_SEATS_IN_USE);
    expect(event.setSessions([session()], ids("m"), 1, NO_SEATS_IN_USE)).toBeNull();
    expect(event.toPersistence()).toMatchObject({ version: 2, sessions: [{ id: "n1" }] });
    expect(() =>
      event.setSessions([session({ capacity: 9 })], ids("m"), 1, NO_SEATS_IN_USE),
    ).toThrow(StaleVersionError);
  });

  it("refuse un identifiant inconnu ou répété, et des nombres impossibles", () => {
    const refuse = (...lines: SessionInput[]) => {
      const event = draft();
      event.setSessions([session()], ids(), 1, NO_SEATS_IN_USE);
      return () => event.setSessions(lines, ids("m"), 2, NO_SEATS_IN_USE);
    };
    expect(refuse(session({ id: "x" }))).toThrow(UnknownEventLineError);
    expect(refuse(session({ id: "n1" }), session({ id: "n1" }))).toThrow(UnknownEventLineError);
    for (const bad of [
      { capacity: 0 },
      { durationMinutes: 0 },
      { durationMinutes: 9999 },
      { doorsMinutesBefore: -1 },
      { capacity: 1.5 },
    ]) {
      expect(refuse(session(bad))).toThrow(InvalidSessionError);
    }
  });

  it("refuse l'heure qui n'existe pas, et tient la durée réelle cette nuit-là", () => {
    expect(() =>
      draft().setSessions(
        [session({ day: DST_NIGHT, startTime: "02:30" })],
        ids(),
        1,
        NO_SEATS_IN_USE,
      ),
    ).toThrow(NonexistentLocalTimeError);
    const event = draft();
    event.setSessions(
      [session({ day: "2026-03-28", startTime: "23:00", durationMinutes: 300 })],
      ids(),
      1,
      NO_SEATS_IN_USE,
    );
    const [saved] = event.toPersistence().sessions;
    expect(saved?.endsAt && instantToLocal(saved.endsAt)).toEqual({
      day: DST_NIGHT,
      time: "05:00",
    });
  });
});

describe("Event — les tarifs", () => {
  it("garde l'ordre donné ; le changer seul est un changement", () => {
    const event = draft();
    event.setTicketTypes(
      [ticket(), ticket({ name: { fr: "Réduit" }, priceCents: 0 })],
      ids(),
      1,
      NO_SEATS_IN_USE,
      CANNOT_SELL,
    );
    const reordered = [
      ticket({ id: "n2", name: { fr: "Réduit" }, priceCents: 0 }),
      ticket({ id: "n1" }),
    ];
    expect(event.setTicketTypes(reordered, ids("m"), 2, NO_SEATS_IN_USE, CANNOT_SELL)).toEqual({
      added: [],
      changed: [],
      archived: [],
    });
    expect(event.toPersistence().ticketTypes.map(({ id }) => id)).toEqual(["n2", "n1"]);
    expect(event.setTicketTypes(reordered, ids("m"), 3, NO_SEATS_IN_USE, CANNOT_SELL)).toBeNull();
  });

  it("dit l'ancien et le nouveau prix, au centime", () => {
    const event = draft();
    event.setTicketTypes([ticket()], ids(), 1, NO_SEATS_IN_USE, CANNOT_SELL);
    const changes = event.setTicketTypes(
      [ticket({ id: "n1", priceCents: 2505 })],
      ids("m"),
      2,
      NO_SEATS_IN_USE,
      CANNOT_SELL,
    );
    expect(changes?.changed[0]).toMatch(/25,00 €.* → .*25,05 €/u);
  });

  it("un quota ne dépasse pas les places, dans les deux sens ; sans séance, il se saisit", () => {
    const event = draft();
    event.setTicketTypes([ticket({ quota: 800 })], ids("t"), 1, NO_SEATS_IN_USE, CANNOT_SELL);
    expect(() =>
      event.setSessions([session({ capacity: 500 })], ids(), 2, NO_SEATS_IN_USE),
    ).toThrow(QuotaAboveCapacityError);
    event.setSessions(
      [session({ capacity: 500 }), session({ day: "2026-03-21", capacity: 300 })],
      ids(),
      2,
      NO_SEATS_IN_USE,
    );
    expect(() =>
      event.setTicketTypes(
        [ticket({ id: "t1", quota: 801 })],
        ids("m"),
        3,
        NO_SEATS_IN_USE,
        CANNOT_SELL,
      ),
    ).toThrow(QuotaAboveCapacityError);
  });

  it("refuse un prix négatif ou à virgule, un quota nul, une vente qui ferme avant d'ouvrir", () => {
    const at = (time: string) => ({ day: DAY, time });
    for (const bad of [
      { priceCents: -1 },
      { priceCents: 10.5 },
      { quota: 0 },
      { maxPerOrder: 0 },
      { salesOpenAt: at("12:00"), salesCloseAt: at("12:00") },
    ]) {
      expect(() =>
        draft().setTicketTypes([ticket(bad)], ids(), 1, NO_SEATS_IN_USE, CANNOT_SELL),
      ).toThrow(InvalidTicketTypeError);
    }
  });
});

describe("Event — la copie", () => {
  const COPY = { id: "e2", number: "EV-2026-0043", legalEntityId: "arcs" };

  it("décale tout au jour donné, garde l'heure malgré le changement d'heure, et tire de neufs identifiants", () => {
    const event = draft();
    event.correct({ ...INPUT, opensAt: { day: "2026-03-01", time: "10:00" } }, NONE, 1);
    event.setSessions([session(), session({ day: "2026-03-21" })], ids(), 2, NO_SEATS_IN_USE);
    event.setTicketTypes(
      [ticket({ salesCloseAt: { day: DAY, time: "18:00" } })],
      ids("t"),
      3,
      NO_SEATS_IN_USE,
      CANNOT_SELL,
    );

    const copy = event
      .copyFor(COPY, { day: "2026-04-03", slug: "copie", nextId: ids("c") }, NONE)
      .toPersistence();

    expect(copy).toMatchObject({
      ...COPY,
      slug: "copie",
      opensAt: null,
      status: "draft",
      version: 1,
    });
    expect(copy.sessions.map(({ startsAt }) => instantToLocal(startsAt))).toEqual([
      { day: "2026-04-03", time: "22:00" },
      { day: "2026-04-04", time: "22:00" },
    ]);
    const [type] = copy.ticketTypes;
    expect(type?.salesCloseAt && instantToLocal(type.salesCloseAt)).toEqual({
      day: "2026-04-03",
      time: "18:00",
    });
    expect([...copy.sessions, ...copy.ticketTypes].map(({ id }) => id)).toEqual(["c1", "c2", "c3"]);
  });

  it("exige un jour quand il y a des séances, et refuse le lieu d'une autre société", () => {
    const event = draft();
    const to = { day: null, slug: "copie", nextId: ids() };
    expect(event.copyFor(COPY, to, NONE).toPersistence().sessions).toEqual([]);
    event.setSessions([session()], ids(), 1, NO_SEATS_IN_USE);
    expect(() => event.copyFor(COPY, to, NONE)).toThrow(CopyDayRequiredError);
    const isere = { ...COPY, legalEntityId: "isere" };
    expect(() =>
      event.copyFor(isere, { ...to, day: DAY }, { venue: choice(), theme: null }),
    ).toThrow(VenueNotSelectableError);
  });
});
