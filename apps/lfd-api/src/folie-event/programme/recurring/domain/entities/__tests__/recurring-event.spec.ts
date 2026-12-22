import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import type { Choice } from "../../../../event/domain/entities/event-choices.js";
import {
  InvalidSessionError,
  InvalidTicketTypeError,
  QuotaAboveCapacityError,
  ThemeNotSelectableError,
  VenueNotSelectableError,
} from "../../../../event/domain/errors/event-errors.js";
import {
  DayAlreadyPlannedError,
  DayNotPlannedError,
  DayOutOfPeriodError,
  DayPassedError,
  InvalidRecurringSettingsError,
  StartTimeMissingError,
  TooManyDaysError,
} from "../../errors/recurring-errors.js";
import { assertStartTimeExists } from "../../services/date-content.js";
import { RecurringEvent } from "../recurring-event.js";
import type { RecurringSettingsInput, TicketTemplateInput } from "../recurring-settings.js";

// L'horloge est donnée au domaine : ces dates ne se comparent qu'entre elles.
const TODAY = "2026-12-10";
const PAST = "2026-12-03";
const NEXT = "2026-12-17";
const SATURDAY = "2026-12-19";
const seen = (version: number) => ({ today: TODAY, version });

const TICKET: TicketTemplateInput = {
  name: { fr: "Entrée libre" },
  priceCents: 0,
  quota: null,
  maxPerOrder: 6,
  salesOpenMinutesBefore: null,
  salesCloseMinutesBefore: null,
};
const INPUT: RecurringSettingsInput = {
  title: { fr: "Les jeudis" },
  startsOn: PAST,
  endsOn: "2027-01-14",
  everyWeeks: 1,
  startTime: "18:00",
  durationMinutes: 240,
  doorsMinutesBefore: 30,
  capacity: 500,
  opensMinutesBefore: null,
  ticketTypes: [TICKET],
};
const choice = (id: string, over: Partial<Choice> = {}): Choice => ({
  id,
  legalEntityId: "arcs",
  inService: true,
  ...over,
});
const VENUE = choice("v1");
const THEMES = [choice("A"), choice("B")];

function declare(
  over: Partial<RecurringSettingsInput> = {},
  choices = { venue: VENUE, rotation: THEMES },
) {
  let rank = 0;
  return RecurringEvent.declare(
    { id: "r1", legalEntityId: "arcs" },
    { ...INPUT, ...over },
    choices,
    () => `n${String((rank += 1))}`,
  );
}

describe("RecurringEvent — les réglages", () => {
  it.each<[string, Partial<RecurringSettingsInput>]>([
    ["une fin avant le début", { endsOn: "2026-12-02" }],
    ["un jour qui n'existe pas", { endsOn: "2027-02-30" }],
    ["plus de 366 jours", { endsOn: "2027-12-04" }],
    ["une cadence nulle", { everyWeeks: 0 }],
    ["une cadence de cinq semaines", { everyWeeks: 5 }],
    ["une cadence à virgule", { everyWeeks: 1.5 }],
    ["une heure impossible", { startTime: "24:00" }],
    ["une ouverture après le début", { opensMinutesBefore: -1 }],
    [
      "une vente qui ferme avant d'ouvrir",
      { ticketTypes: [{ ...TICKET, salesOpenMinutesBefore: 60, salesCloseMinutesBefore: 60 }] },
    ],
  ])("refuse %s", (_, over) => {
    expect(() => declare(over)).toThrow(InvalidRecurringSettingsError);
  });

  it("366 jours tiennent ; séances et tarifs suivent les règles d'un événement", () => {
    expect(declare({ endsOn: "2027-12-03" }).title).toBe("Les jeudis");
    expect(() => declare({ capacity: 0 })).toThrow(InvalidSessionError);
    expect(() => declare({ ticketTypes: [{ ...TICKET, priceCents: -1 }] })).toThrow(
      InvalidTicketTypeError,
    );
    expect(() => declare({ ticketTypes: [{ ...TICKET, quota: 501 }] })).toThrow(
      QuotaAboveCapacityError,
    );
  });

  it("refuse un lieu ou un thème archivé, ou d'une autre société", () => {
    for (const over of [{ inService: false }, { legalEntityId: "isere" }]) {
      const bad = choice("x", over);
      expect(() => declare({}, { venue: bad, rotation: [] })).toThrow(VenueNotSelectableError);
      expect(() => declare({}, { venue: VENUE, rotation: [...THEMES, bad] })).toThrow(
        ThemeNotSelectableError,
      );
    }
  });
});

describe("RecurringEvent — le calendrier", () => {
  it("saute et reprend ; rejoué, rien ; dépassé, refusé", () => {
    const recurring = declare();
    expect(recurring.skip(NEXT, seen(1))).toBe(true);
    expect(recurring.skip(NEXT, seen(1))).toBe(false);
    expect(() => recurring.resume(NEXT, seen(1))).toThrow(StaleVersionError);
    expect(recurring.resume(NEXT, seen(2))).toBe(true);
    expect(recurring.resume(NEXT, seen(2))).toBe(false);
    expect(recurring.planned(NEXT).skipped).toBe(false);
  });

  it("ne change ni le passé, ni aujourd'hui, ni un jour inconnu", () => {
    const recurring = declare();
    for (const day of [PAST, TODAY]) {
      expect(() => recurring.skip(day, seen(1))).toThrow(DayPassedError);
      expect(() => recurring.imposeTheme(day, choice("Z"), seen(1))).toThrow(DayPassedError);
    }
    expect(() => recurring.skip(SATURDAY, seen(1))).toThrow(DayNotPlannedError);
    expect(() => recurring.imposeTheme(SATURDAY, null, seen(1))).toThrow(DayNotPlannedError);
  });

  it("ajoute un jour dans la période, une seule fois ; sauté, il se reprend", () => {
    const recurring = declare();
    expect(recurring.add(SATURDAY, seen(1))).toBe(true);
    expect(recurring.add(SATURDAY, seen(1))).toBe(false);
    recurring.skip(SATURDAY, seen(2));
    expect(() => recurring.add(SATURDAY, seen(3))).toThrow(DayAlreadyPlannedError);
    expect(() => recurring.add(NEXT, seen(3))).toThrow(DayAlreadyPlannedError);
    expect(() => recurring.add("2027-01-15", seen(3))).toThrow(DayOutOfPeriodError);
    expect(() => recurring.add("2026-12-32", seen(3))).toThrow(DayOutOfPeriodError);
    expect(() => recurring.add("2026-12-05", seen(3))).toThrow(DayPassedError);
    recurring.resume(SATURDAY, seen(3));
    expect(recurring.planned(SATURDAY)).toMatchObject({ added: true, skipped: false });
  });

  it("80 dates au plus", () => {
    const recurring = declare({ endsOn: "2027-12-03" });
    let version = 1;
    const addNext = (day: string) => {
      recurring.add(day, seen(version));
      version += 1;
    };
    const fill = () => {
      for (let i = 0; i < 80; i += 1) {
        addNext(new Date(Date.UTC(2027, 0, 8 + i + Math.floor(i / 6))).toISOString().slice(0, 10));
      }
    };
    expect(fill).toThrow(TooManyDaysError);
  });

  it("choisit un thème, puis rend le jour à la rotation", () => {
    const recurring = declare();
    expect(recurring.planned(NEXT).themeId).toBe("A");
    expect(recurring.imposeTheme(NEXT, choice("Z"), seen(1))).toBe(true);
    expect(recurring.imposeTheme(NEXT, choice("Z"), seen(1))).toBe(false);
    expect(recurring.planned(NEXT)).toMatchObject({ themeId: "Z", themeImposed: true });
    expect(recurring.imposeTheme(NEXT, null, seen(2))).toBe(true);
    expect(recurring.planned(NEXT)).toMatchObject({ themeId: "A", themeImposed: false });
    const archived = choice("W", { inService: false });
    expect(() => recurring.imposeTheme(NEXT, archived, seen(3))).toThrow(ThemeNotSelectableError);
  });

  it("prépare de demain à la fin, sans les jours sautés ni ceux qui existent", () => {
    const recurring = declare();
    recurring.skip(NEXT, seen(1));
    const days = recurring.daysToPrepare(new Set(["2026-12-31"]), seen(2)).map(({ day }) => day);
    expect(days).toEqual(["2026-12-24", "2027-01-07", "2027-01-14"]);
    expect(() => recurring.daysToPrepare(new Set(), seen(1))).toThrow(StaleVersionError);
    expect(recurring.daysToPrepare(new Set([...days, "2026-12-31"]), seen(1))).toEqual([]);
  });

  it("nomme la nuit où l'heure de début n'existe pas", () => {
    expect(() => {
      assertStartTimeExists(["2027-03-21", "2027-03-28"], "02:30");
    }).toThrow(StartTimeMissingError);
    expect(() => {
      assertStartTimeExists(["2027-03-28"], "18:00");
    }).not.toThrow();
  });
});

describe("RecurringEvent — le changer", () => {
  const CHOICES = { venue: VENUE, rotation: THEMES };
  const change = (
    recurring: RecurringEvent,
    over: Partial<RecurringSettingsInput>,
    version: number,
    choices = CHOICES,
  ) => recurring.change({ ...INPUT, ...over }, choices, () => "neuf", version);

  it("dit ce qui change, l'ancien et le nouveau ; rejoué, rien ; dépassé, refusé", () => {
    const recurring = declare();
    const dearer = { startTime: "19:00", ticketTypes: [{ ...TICKET, id: "n1", priceCents: 500 }] };
    expect(change(recurring, dearer, 1)).toEqual({
      startTime: { from: "18:00", to: "19:00" },
      ticketTypes: {
        from: ["Entrée libre, 0,00 €, sans quota, 6 par commande"],
        to: ["Entrée libre, 5,00 €, sans quota, 6 par commande"],
      },
    });
    expect(change(recurring, dearer, 1)).toBeNull();
    expect(() => change(recurring, {}, 1)).toThrow(StaleVersionError);
    expect(recurring.toPersistence()).toMatchObject({ version: 2, ticketTypes: [{ id: "n1" }] });
  });

  it("garde un lieu ou un thème archivé depuis, mais n'en prend pas un nouveau", () => {
    const recurring = declare();
    const old = { inService: false };
    const held = { venue: choice("v1", old), rotation: [choice("A", old)] };
    expect(change(recurring, {}, 1, held)).toHaveProperty("rotation");
    expect(() => change(recurring, {}, 2, { venue: VENUE, rotation: [choice("C", old)] })).toThrow(
      ThemeNotSelectableError,
    );
    expect(() => change(recurring, {}, 2, { venue: choice("v2", old), rotation: [] })).toThrow(
      VenueNotSelectableError,
    );
  });

  it("un jour ajouté sort avec la période, et revient avec elle, sauté s'il l'était", () => {
    const recurring = declare();
    recurring.add(SATURDAY, seen(1));
    recurring.skip(SATURDAY, seen(2));
    change(recurring, { endsOn: NEXT }, 3);
    expect(recurring.knows(SATURDAY)).toBe(false);
    change(recurring, {}, 4);
    expect(recurring.planned(SATURDAY)).toMatchObject({ added: true, skipped: true });
  });
});
