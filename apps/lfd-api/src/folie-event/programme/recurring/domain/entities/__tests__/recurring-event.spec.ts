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
  SlotsCollideError,
  StartTimeMissingError,
  TooManyDaysError,
  UnknownSlotError,
} from "../../errors/recurring-errors.js";
import { assertStartTimesExist, dateContent, NO_THEME } from "../../services/date-content.js";
import { occurrenceKey } from "../../services/recurring-calendar.js";
import { RecurringEvent } from "../recurring-event.js";
import { slotsRecopied, touchesEveryDate } from "../recurring-plan.js";
import type { RecurringSettingsInput, TicketTemplateInput } from "../recurring-settings.js";
import type { SlotInput } from "../recurring-slots.js";

// L'horloge est donnée au domaine : ces dates ne se comparent qu'entre elles.
const TODAY = "2026-12-10";
const PAST = "2026-12-03";
const NEXT = "2026-12-17";
const SATURDAY = "2026-12-19";
/** Le premier identifiant tiré est celui du créneau. */
const at = (day: string, slotId = "n1") => ({ slotId, day });
const keys = (...days: string[]) => new Set(days.map((day) => occurrenceKey(at(day))));
const seen = (version: number) => ({ today: TODAY, version });

const TICKET: TicketTemplateInput = {
  name: { fr: "Entrée libre" },
  priceCents: 0,
  quota: null,
  maxPerOrder: 6,
  salesOpenMinutesBefore: null,
  salesCloseMinutesBefore: null,
};
const within = (startsOn: string, endsOn: string) => ({
  periods: [{ startsOn, endsOn }],
  exceptions: [],
});
const until = (endsOn: string) => within(PAST, endsOn);
const SLOT: SlotInput = {
  weekdays: [4],
  startTime: "18:00",
  durationMinutes: 240,
  doorsMinutesBefore: 30,
  capacity: 500,
};
const INPUT: RecurringSettingsInput = {
  title: { fr: "Les jeudis" },
  ...within(PAST, "2027-01-14"),
  everyWeeks: 1,
  slots: [SLOT],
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
  choices = { venue: VENUE, rotations: [THEMES] },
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
    ["une fin avant le début", until("2026-12-02")],
    ["un jour qui n'existe pas", until("2027-02-30")],
    ["plus de 366 jours", until("2027-12-04")],
    ["une cadence nulle", { everyWeeks: 0 }],
    ["une cadence de cinq semaines", { everyWeeks: 5 }],
    ["une cadence à virgule", { everyWeeks: 1.5 }],
    ["une heure impossible", { slots: [{ ...SLOT, startTime: "24:00" }] }],
    ["une ouverture après le début", { opensMinutesBefore: -1 }],
    [
      "une vente qui ferme avant d'ouvrir",
      { ticketTypes: [{ ...TICKET, salesOpenMinutesBefore: 60, salesCloseMinutesBefore: 60 }] },
    ],
  ])("refuse %s", (_, over) => {
    expect(() => declare(over)).toThrow(InvalidRecurringSettingsError);
  });

  it("366 jours tiennent ; séances et tarifs suivent les règles d'un événement", () => {
    expect(declare(until("2027-12-03")).title).toBe("Les jeudis");
    expect(() => declare({ slots: [{ ...SLOT, capacity: 0 }] })).toThrow(InvalidSessionError);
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
      expect(() => declare({}, { venue: bad, rotations: [[]] })).toThrow(VenueNotSelectableError);
      expect(() => declare({}, { venue: VENUE, rotations: [[...THEMES, bad]] })).toThrow(
        ThemeNotSelectableError,
      );
    }
  });
});

describe("RecurringEvent — le calendrier", () => {
  it("saute et reprend ; rejoué, rien ; dépassé, refusé", () => {
    const recurring = declare();
    expect(recurring.skip(at(NEXT), seen(1))).toBe(true);
    expect(recurring.skip(at(NEXT), seen(1))).toBe(false);
    expect(() => recurring.resume(at(NEXT), seen(1))).toThrow(StaleVersionError);
    expect(recurring.resume(at(NEXT), seen(2))).toBe(true);
    expect(recurring.resume(at(NEXT), seen(2))).toBe(false);
    expect(recurring.planned(at(NEXT)).skipped).toBe(false);
  });

  it("ne change ni le passé, ni aujourd'hui, ni un jour inconnu", () => {
    const recurring = declare();
    for (const day of [PAST, TODAY]) {
      expect(() => recurring.skip(at(day), seen(1))).toThrow(DayPassedError);
      expect(() => recurring.imposeTheme(at(day), choice("Z"), seen(1))).toThrow(DayPassedError);
    }
    expect(() => recurring.skip(at(SATURDAY), seen(1))).toThrow(DayNotPlannedError);
    expect(() => recurring.imposeTheme(at(SATURDAY), null, seen(1))).toThrow(DayNotPlannedError);
  });

  it("ajoute un jour dans la période, une seule fois ; sauté, il se reprend", () => {
    const recurring = declare();
    expect(recurring.add(at(SATURDAY), seen(1))).toBe(true);
    expect(recurring.add(at(SATURDAY), seen(1))).toBe(false);
    recurring.skip(at(SATURDAY), seen(2));
    expect(() => recurring.add(at(SATURDAY), seen(3))).toThrow(DayAlreadyPlannedError);
    expect(() => recurring.add(at(NEXT), seen(3))).toThrow(DayAlreadyPlannedError);
    expect(() => recurring.add(at("2027-01-15"), seen(3))).toThrow(DayOutOfPeriodError);
    expect(() => recurring.add(at("2026-12-32"), seen(3))).toThrow(DayOutOfPeriodError);
    expect(() => recurring.add(at("2026-12-05"), seen(3))).toThrow(DayPassedError);
    recurring.resume(at(SATURDAY), seen(3));
    expect(recurring.planned(at(SATURDAY))).toMatchObject({ added: true, skipped: false });
  });

  it("320 dates au plus, à la création, en changeant comme en ajoutant", () => {
    const daily = { ...SLOT, weekdays: [1, 2, 3, 4, 5, 6, 7] };
    const all = { ...until("2027-12-03"), slots: [daily] };
    expect(() => declare(all)).toThrow(TooManyDaysError);
    const recurring = declare({ ...all, ...until("2027-10-18") });
    expect(recurring.calendar()).toHaveLength(320);
    const wider = { ...INPUT, ...all, slots: [{ ...daily, id: "n1" }] };
    const choices = { venue: VENUE, rotations: [THEMES] };
    expect(() => recurring.change(wider, choices, () => "neuf", 1)).toThrow(TooManyDaysError);
  });

  it("choisit un thème, puis rend le jour à la rotation", () => {
    const recurring = declare();
    expect(recurring.planned(at(NEXT)).themeId).toBe("A");
    expect(recurring.imposeTheme(at(NEXT), choice("Z"), seen(1))).toBe(true);
    expect(recurring.imposeTheme(at(NEXT), choice("Z"), seen(1))).toBe(false);
    expect(recurring.planned(at(NEXT))).toMatchObject({ themeId: "Z", themeImposed: true });
    expect(recurring.imposeTheme(at(NEXT), null, seen(2))).toBe(true);
    expect(recurring.planned(at(NEXT))).toMatchObject({ themeId: "A", themeImposed: false });
    const archived = choice("W", { inService: false });
    expect(() => recurring.imposeTheme(at(NEXT), archived, seen(3))).toThrow(
      ThemeNotSelectableError,
    );
  });

  it("prépare de demain à la fin, sans les jours sautés ni ceux qui existent", () => {
    const recurring = declare();
    recurring.skip(at(NEXT), seen(1));
    const days = recurring.daysToPrepare(keys("2026-12-31"), seen(2)).map(({ day }) => day);
    expect(days).toEqual(["2026-12-24", "2027-01-07", "2027-01-14"]);
    expect(() => recurring.daysToPrepare(new Set(), seen(1))).toThrow(StaleVersionError);
    expect(recurring.daysToPrepare(keys(...days, "2026-12-31"), seen(1))).toEqual([]);
  });

  it("nomme la nuit où l'heure de début n'existe pas", () => {
    expect(() => {
      assertStartTimesExist([
        { day: "2027-03-21", startTime: "02:30" },
        { day: "2027-03-28", startTime: "02:30" },
      ]);
    }).toThrow(StartTimeMissingError);
    expect(() => {
      assertStartTimesExist([{ day: "2027-03-28", startTime: "18:00" }]);
    }).not.toThrow();
  });
});

describe("RecurringEvent — le changer", () => {
  const CHOICES = { venue: VENUE, rotations: [THEMES] };
  const change = (
    recurring: RecurringEvent,
    over: Partial<RecurringSettingsInput>,
    version: number,
    choices = CHOICES,
  ) =>
    recurring.change(
      { ...INPUT, slots: [{ ...SLOT, id: "n1" }], ...over },
      choices,
      () => "neuf",
      version,
    );

  it("dit ce qui change, l'ancien et le nouveau ; rejoué, rien ; dépassé, refusé", () => {
    const recurring = declare();
    const dearer = {
      slots: [{ ...SLOT, id: "n1", startTime: "19:00" }],
      ticketTypes: [{ ...TICKET, id: "n2", priceCents: 500 }],
    };
    expect(change(recurring, dearer, 1)).toEqual({
      slots: {
        from: ["jeu 18:00, 240 min, portes 30 min avant, 500 places"],
        to: ["jeu 19:00, 240 min, portes 30 min avant, 500 places"],
      },
      ticketTypes: {
        from: ["Entrée libre, 0,00 €, sans quota, 6 par commande"],
        to: ["Entrée libre, 5,00 €, sans quota, 6 par commande"],
      },
    });
    expect(change(recurring, dearer, 1)).toBeNull();
    expect(() => change(recurring, {}, 1)).toThrow(StaleVersionError);
    expect(recurring.toPersistence()).toMatchObject({ version: 2, ticketTypes: [{ id: "n2" }] });
  });

  it("garde un lieu ou un thème archivé depuis, mais n'en prend pas un nouveau", () => {
    const recurring = declare();
    const old = { inService: false };
    const held = { venue: choice("v1", old), rotations: [[choice("A", old)]] };
    expect(change(recurring, {}, 1, held)).toHaveProperty("rotation");
    expect(() =>
      change(recurring, {}, 2, { venue: VENUE, rotations: [[choice("C", old)]] }),
    ).toThrow(ThemeNotSelectableError);
    expect(() => change(recurring, {}, 2, { venue: choice("v2", old), rotations: [[]] })).toThrow(
      VenueNotSelectableError,
    );
  });

  it("un jour ajouté sort avec la période, et revient avec elle, sauté s'il l'était", () => {
    const recurring = declare();
    recurring.add(at(SATURDAY), seen(1));
    recurring.skip(at(SATURDAY), seen(2));
    change(recurring, until(NEXT), 3);
    expect(recurring.knows(at(SATURDAY))).toBe(false);
    change(recurring, {}, 4);
    expect(recurring.planned(at(SATURDAY))).toMatchObject({ added: true, skipped: true });
  });
});

describe("RecurringEvent — plusieurs créneaux", () => {
  // Folie Cycling : tous les soirs de semaine, et le mercredi matin.
  const EVENING: SlotInput = { ...SLOT, weekdays: [5, 1, 2, 3, 4], startTime: "17:30" };
  const MORNING: SlotInput = { ...SLOT, weekdays: [3], startTime: "09:30" };
  const WEEK = within("2026-12-14", "2026-12-20");
  const two = { venue: VENUE, rotations: [[choice("soir")], [choice("matin")]] };
  const cycling = () => declare({ ...WEEK, slots: [EVENING, MORNING] }, two);

  it("chaque créneau tient ses jours, à son heure et avec son thème", () => {
    expect(
      cycling()
        .calendar()
        .map(({ day, startTime, themeId }) => `${day.slice(8)} ${startTime} ${String(themeId)}`),
    ).toEqual([
      "14 17:30 soir",
      "15 17:30 soir",
      "16 09:30 matin",
      "16 17:30 soir",
      "17 17:30 soir",
      "18 17:30 soir",
    ]);
  });

  it("sauter le cours du matin laisse celui du soir", () => {
    const recurring = cycling();
    const wednesday = "2026-12-16";
    recurring.skip(at(wednesday, "n2"), seen(1));
    expect(recurring.planned(at(wednesday, "n2")).skipped).toBe(true);
    expect(recurring.planned(at(wednesday, "n1")).skipped).toBe(false);
    expect(recurring.daysToPrepare(new Set(), seen(2))).toHaveLength(5);
  });

  it("refuse aucun créneau, aucun jour, un jour inconnu, ou deux au même moment", () => {
    const slotted = (...slots: SlotInput[]) =>
      declare({ slots }, { venue: VENUE, rotations: slots.map(() => []) });
    for (const slots of [
      [],
      [{ ...SLOT, weekdays: [] }],
      [{ ...SLOT, weekdays: [8] }],
      [EVENING, { ...MORNING, startTime: "17:30" }],
    ]) {
      expect(() => slotted(...slots)).toThrow(InvalidRecurringSettingsError);
    }
    // Deux jours différents à la même heure, ou deux qui se chevauchent : permis.
    expect(() => slotted(MORNING, { ...MORNING, weekdays: [4] })).not.toThrow();
    expect(() => slotted(EVENING, { ...EVENING, startTime: "18:00" })).not.toThrow();
  });

  it("un jour ajouté ne double pas un autre créneau, dans un sens comme dans l'autre", () => {
    const recurring = cycling();
    const saturday = "2026-12-19";
    recurring.add(at(saturday, "n2"), seen(1));
    const later = [
      { ...EVENING, id: "n1", weekdays: [1, 6], startTime: "09:30" },
      { ...MORNING, id: "n2" },
    ];
    expect(() =>
      recurring.change({ ...INPUT, ...WEEK, slots: later }, two, () => "neuf", 2),
    ).toThrow(SlotsCollideError);
    const same = declare(
      { ...WEEK, slots: [MORNING, { ...MORNING, weekdays: [4] }] },
      { venue: VENUE, rotations: [[], []] },
    );
    expect(() => same.add(at("2026-12-16", "n2"), seen(1))).toThrow(DayAlreadyPlannedError);
  });

  it("un créneau inconnu se refuse ; ses quotas tiennent dans la plus petite jauge", () => {
    const recurring = cycling();
    const unknown = { ...INPUT, ...WEEK, slots: [{ ...EVENING, id: "autre" }] };
    const one = { venue: VENUE, rotations: [[]] };
    expect(() => recurring.change(unknown, one, () => "neuf", 1)).toThrow(UnknownSlotError);
    expect(() =>
      declare(
        { slots: [EVENING, { ...MORNING, capacity: 20 }], ticketTypes: [{ ...TICKET, quota: 21 }] },
        { venue: VENUE, rotations: [[], []] },
      ),
    ).toThrow(QuotaAboveCapacityError);
  });

  it("seul le créneau changé réécrit ses dates", () => {
    const recurring = cycling();
    const before = recurring.settings.slots;
    const later = [
      { ...EVENING, id: "n1" },
      { ...MORNING, id: "n2", startTime: "10:00" },
    ];
    const changes = recurring.change({ ...INPUT, ...WEEK, slots: later }, two, () => "neuf", 1);
    expect(changes === null ? null : touchesEveryDate(changes)).toBe(false);
    expect([...slotsRecopied(before, recurring.settings.slots)]).toEqual(["n2"]);
  });
});

describe("RecurringEvent — ce que le public voit", () => {
  const PUMP: SlotInput = {
    ...SLOT,
    title: { fr: "Folie Pump" },
    posterUrl: "pump.jpg",
    text: { fr: "Du muscle." },
  };
  const club = () =>
    declare(
      {
        posterUrl: "club.jpg",
        text: { fr: "Le club." },
        slots: [PUMP, { ...SLOT, weekdays: [5] }],
      },
      { venue: VENUE, rotations: [[], []] },
    );
  const shown = (recurring: RecurringEvent, slotId: string, theme = NO_THEME) => {
    const slot = recurring.slot(slotId);
    if (slot === null) {
      throw new RangeError("créneau inconnu");
    }
    const { details } = dateContent(recurring, { slot, day: NEXT, slug: "x", theme }, () => "s");
    const { title, posterUrl, text, themeId } = details;
    return [title.fr, posterUrl, text?.fr ?? null, themeId];
  };

  it("une date montre son créneau, sinon l'événement récurrent ; un thème passe devant", () => {
    const recurring = club();
    expect(shown(recurring, "n1")).toEqual(["Folie Pump", "pump.jpg", "Du muscle.", null]);
    expect(shown(recurring, "n2")).toEqual(["Les jeudis", "club.jpg", "Le club.", null]);
    // Un thème sans texte laisse celui du créneau.
    const theme = { themeId: "A", posterUrl: "disco.jpg", text: null };
    expect(shown(recurring, "n1", theme)).toEqual(["Folie Pump", "disco.jpg", "Du muscle.", "A"]);
  });

  it("l'envoi qui n'en parle pas les garde, vide il les efface ; le changement se dit", () => {
    const recurring = club();
    const change = (first: Partial<SlotInput>, version: number) =>
      recurring.change(
        {
          ...INPUT,
          slots: [
            { ...SLOT, id: "n1", ...first },
            { ...SLOT, id: "n2", weekdays: [5] },
          ],
        },
        { venue: VENUE, rotations: [[], []] },
        () => "neuf",
        version,
      );
    expect(change({}, 1)).toEqual(
      expect.not.objectContaining({ slots: expect.anything() as object }),
    );
    const changes = change({ title: { fr: " " }, posterUrl: null, text: { fr: "Fort." } }, 1);
    expect(changes?.slots?.from[0]).toMatch(/^Folie Pump : jeu 18:00.*affiche propre$/u);
    expect(changes?.slotTexts).toEqual({ from: ["Du muscle."], to: ["Fort."] });
    expect(shown(recurring, "n1")).toEqual(["Les jeudis", "club.jpg", "Fort.", null]);
  });

  it("suit une image remplacée à la médiathèque, la sienne et celles de ses créneaux", () => {
    const recurring = club();
    expect(recurring.repointPoster("autre.jpg", "neuve.jpg")).toBe(false);
    expect(recurring.repointPoster("pump.jpg", "neuve.jpg")).toBe(true);
    expect(recurring.toPersistence()).toMatchObject({
      version: 2,
      posterUrl: "club.jpg",
      slots: [{ posterUrl: "neuve.jpg" }, { posterUrl: null }],
    });
  });
});

describe("RecurringEvent — périodes et exceptions", () => {
  const range = (startsOn: string, endsOn = startsOn) => ({ startsOn, endsOn });

  it("refuse ce qui ne se lit pas : aucune période, un chevauchement, une exception à l'envers", () => {
    const refused = [
      { periods: [] },
      { periods: [range("2027-01-01", "2027-01-31"), range("2027-01-31", "2027-02-10")] },
      { periods: [range("2027-01-01"), range("2028-01-02")] },
      { periods: Array.from({ length: 13 }, (_, i) => range(`2027-01-${String(i + 10)}`)) },
      { exceptions: [range("2027-01-05", "2027-01-04")] },
      { exceptions: Array.from({ length: 61 }, () => range("2027-01-05")) },
    ];
    for (const over of refused) {
      expect(() => declare(over)).toThrow(InvalidRecurringSettingsError);
    }
    expect(() => declare({ periods: [range("2027-01-01"), range("2027-01-02")] })).not.toThrow();
  });

  it("dit le changement en mots, et refuse un jour ajouté dans une exception", () => {
    const recurring = declare();
    const over = { exceptions: [range("2027-01-07", "2027-01-10")] };
    const changes = recurring.change(
      { ...INPUT, ...over, slots: [{ ...SLOT, id: "n1" }] },
      { venue: VENUE, rotations: [THEMES] },
      () => "neuf",
      1,
    );
    expect(changes).toMatchObject({
      exceptions: { from: [], to: ["du 2027-01-07 au 2027-01-10"] },
    });
    expect(() => recurring.add(at("2027-01-08"), seen(2))).toThrow(DayOutOfPeriodError);
  });
});
