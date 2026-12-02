import {
  DeliveryZoneGeneratedWithoutRulesError,
  DeliveryZoneWindowBadgeEmptyError,
  DeliveryZoneWindowRangeError,
  DeliveryZoneWindowRuleNotFoundError,
  DeliveryZoneWindowRulesOverlapError,
  DeliveryZoneWindowStepError,
} from "../delivery-zone-errors.js";
import { DeliveryZoneSchedule } from "../delivery-zone-schedule.js";
import {
  DeliveryZoneWindowRule,
  type DeliveryZoneWindowRuleState,
} from "../delivery-zone-window-rule.js";

const MORNING: DeliveryZoneWindowRuleState = {
  weekday: "mon",
  startTime: "06:00",
  endTime: "09:00",
  slotMinutes: 60,
  badge: null,
};

const rule = (overrides: Partial<DeliveryZoneWindowRuleState> = {}): DeliveryZoneWindowRule =>
  DeliveryZoneWindowRule.of({ ...MORNING, ...overrides });

const commercial = (): DeliveryZoneSchedule =>
  DeliveryZoneSchedule.reconstitute({ zoneId: "zone_1", source: "commercial", rules: [] });

describe("DeliveryZoneWindowRule", () => {
  it("accepte une plage que le pas découpe en morceaux égaux", () => {
    expect(rule().toPersistence()).toEqual(MORNING);
  });

  it("refuse une plage vide ou à l'envers", () => {
    expect(() => rule({ endTime: "06:00" })).toThrow(DeliveryZoneWindowRangeError);
    expect(() => rule({ startTime: "10:00" })).toThrow(DeliveryZoneWindowRangeError);
  });

  it("refuse un pas qui ne divise pas la plage — le dernier morceau serait tronqué", () => {
    expect(() => rule({ slotMinutes: 45, endTime: "07:00" })).toThrow(DeliveryZoneWindowStepError);
  });

  it("refuse un pas nul ou négatif", () => {
    expect(() => rule({ slotMinutes: 0 })).toThrow(DeliveryZoneWindowStepError);
    expect(() => rule({ slotMinutes: -60 })).toThrow(DeliveryZoneWindowStepError);
  });

  it("refuse un badge vide et garde un badge rogné", () => {
    expect(() => rule({ badge: "  " })).toThrow(DeliveryZoneWindowBadgeEmptyError);
    expect(rule({ badge: " Matin " }).badge).toBe("Matin");
  });
});

describe("DeliveryZoneSchedule", () => {
  it("passe en générée puis revient au commercial sans perdre ses règles (D3)", () => {
    const schedule = commercial();
    schedule.addRule(rule());
    schedule.generate();
    expect(schedule.windowSource).toBe("generated");
    schedule.keepCommercial();
    expect(schedule.windowSource).toBe("commercial");
    expect(schedule.windowRules).toHaveLength(1);
  });

  it("refuse une règle qui chevauche une autre du même jour", () => {
    const schedule = commercial();
    schedule.addRule(rule());
    expect(() => schedule.addRule(rule({ startTime: "08:00", endTime: "10:00" }))).toThrow(
      DeliveryZoneWindowRulesOverlapError,
    );
    expect(schedule.windowRules).toHaveLength(1);
  });

  it("une règle de tous les jours croise celle d'un jour", () => {
    const schedule = commercial();
    schedule.addRule(rule());
    expect(() => schedule.addRule(rule({ weekday: null }))).toThrow(
      DeliveryZoneWindowRulesOverlapError,
    );
  });

  it("admet deux règles bout à bout, et deux jours différents", () => {
    const schedule = commercial();
    schedule.addRule(rule());
    schedule.addRule(rule({ startTime: "09:00", endTime: "11:00" }));
    schedule.addRule(rule({ weekday: "tue" }));
    expect(schedule.windowRules).toHaveLength(3);
  });

  it("retire une règle, et refuse d'en retirer une absente", () => {
    const schedule = commercial();
    schedule.addRule(rule());
    expect(() => schedule.removeRule(rule({ weekday: "tue" }))).toThrow(
      DeliveryZoneWindowRuleNotFoundError,
    );
    schedule.removeRule(rule());
    expect(schedule.windowRules).toHaveLength(0);
  });

  it("replace dit si quelque chose a changé", () => {
    const schedule = commercial();
    expect(schedule.replace("generated", [rule()])).toBe(true);
    expect(schedule.replace("generated", [rule()])).toBe(false);
    expect(schedule.replace("commercial", [rule()])).toBe(true);
  });

  it("replace ne voit aucun changement dans la même grille donnée dans un autre ordre", () => {
    const grid = [
      rule({ weekday: "tue" }),
      rule({ weekday: null, startTime: "12:00", endTime: "14:00" }),
      rule(),
    ];
    const schedule = commercial();
    expect(schedule.replace("generated", grid)).toBe(true);
    expect(schedule.replace("generated", [...grid].reverse())).toBe(false);
  });

  it("tient ses règles dans l'ordre canonique : tous les jours, puis du lundi au dimanche, puis par début", () => {
    const schedule = DeliveryZoneSchedule.reconstitute({
      zoneId: "zone_1",
      source: "generated",
      rules: [
        { ...MORNING, weekday: "sun" },
        { ...MORNING, startTime: "10:00", endTime: "12:00" },
        { ...MORNING, weekday: null, startTime: "14:00", endTime: "16:00" },
        MORNING,
        { ...MORNING, weekday: "fri" },
      ],
    });
    expect(schedule.windowRules.map((r) => r.label())).toEqual([
      "tous les jours 14:00–16:00",
      "mon 06:00–09:00",
      "mon 10:00–12:00",
      "fri 06:00–09:00",
      "sun 06:00–09:00",
    ]);
  });

  it("range dans l'ordre canonique une règle ajoutée", () => {
    const schedule = commercial();
    schedule.addRule(rule({ weekday: "wed" }));
    schedule.addRule(rule());
    expect(schedule.windowRules.map((r) => r.weekday)).toEqual(["mon", "wed"]);
  });

  it("replace refuse un chevauchement et ne touche à rien", () => {
    const schedule = commercial();
    expect(() =>
      schedule.replace("generated", [rule(), rule({ startTime: "07:00", endTime: "08:00" })]),
    ).toThrow(DeliveryZoneWindowRulesOverlapError);
    expect(schedule.toPersistence()).toEqual({ zoneId: "zone_1", source: "commercial", rules: [] });
  });

  it("refuse de reconstituer une base qui porte un chevauchement", () => {
    expect(() =>
      DeliveryZoneSchedule.reconstitute({
        zoneId: "zone_1",
        source: "generated",
        rules: [MORNING, { ...MORNING, weekday: null }],
      }),
    ).toThrow(DeliveryZoneWindowRulesOverlapError);
  });

  it("refuse de générer une zone sans aucune règle", () => {
    const schedule = commercial();
    expect(() => schedule.generate()).toThrow(DeliveryZoneGeneratedWithoutRulesError);
    expect(schedule.windowSource).toBe("commercial");
  });

  it("replace refuse une source générée sans règle et ne touche à rien", () => {
    const schedule = commercial();
    schedule.addRule(rule());
    expect(() => schedule.replace("generated", [])).toThrow(DeliveryZoneGeneratedWithoutRulesError);
    expect(schedule.toPersistence()).toEqual({
      zoneId: "zone_1",
      source: "commercial",
      rules: [MORNING],
    });
  });

  it("garde une zone commerciale vide : seule la source générée exige une règle", () => {
    const schedule = commercial();
    expect(schedule.replace("commercial", [])).toBe(false);
  });

  it("refuse de retirer la dernière règle d'une zone générée", () => {
    const schedule = commercial();
    schedule.addRule(rule());
    schedule.generate();
    expect(() => schedule.removeRule(rule())).toThrow(DeliveryZoneGeneratedWithoutRulesError);
    expect(schedule.windowRules).toHaveLength(1);
  });
});
