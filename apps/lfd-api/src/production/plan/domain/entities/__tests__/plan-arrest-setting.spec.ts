import {
  InvalidFallbackTimeError,
  InvalidPlanArrestSettingError,
  ManualArrestWithoutCutoffError,
} from "../../errors/plan-arrest-setting-errors.js";
import { PlanArrestSetting, type StoredPlanArrest } from "../plan-arrest-setting.js";

const MANUAL = PlanArrestSetting.of({
  mode: "manual",
  fallback: { daysBefore: 0, time: "04:00" },
});

describe("PlanArrestSetting", () => {
  it("jamais réglé, le plan s'arrête tout seul, sans secours", () => {
    expect(PlanArrestSetting.defaults().choice).toEqual({ mode: "automatic" });
    expect(PlanArrestSetting.defaults().fallback).toBeNull();
  });

  it("à la main, l'heure du secours est une vraie heure", () => {
    expect(MANUAL.fallback).toEqual({ daysBefore: 0, time: "04:00" });
    for (const time of ["24:00", "4h", ""]) {
      expect(() =>
        PlanArrestSetting.of({ mode: "manual", fallback: { daysBefore: 1, time } }),
      ).toThrow(InvalidFallbackTimeError);
    }
  });

  it("sans heure limite générale, le mode manuel est refusé et dit le geste de sortie", () => {
    expect(() => {
      MANUAL.ensureReachable(false);
    }).toThrow(ManualArrestWithoutCutoffError);
    expect(() => {
      MANUAL.ensureReachable(false);
    }).toThrow(/Posez d'abord l'heure limite dans Réglages/u);
    MANUAL.ensureReachable(true);
    PlanArrestSetting.defaults().ensureReachable(false);
  });

  it("aller-retour par la ligne, et égalité sur les trois valeurs", () => {
    expect(PlanArrestSetting.restore(MANUAL.toPersistence(), new Date()).equals(MANUAL)).toBe(true);
    expect(PlanArrestSetting.defaults().toPersistence()).toEqual({
      mode: "automatic",
      fallbackDaysBefore: null,
      fallbackTime: null,
    });
    expect(MANUAL.equals(PlanArrestSetting.defaults())).toBe(false);
    const eve = PlanArrestSetting.of({
      mode: "manual",
      fallback: { daysBefore: 1, time: "04:00" },
    });
    expect(MANUAL.equals(eve)).toBe(false);
  });

  it.each<StoredPlanArrest>([
    { mode: "manual", fallbackDaysBefore: null, fallbackTime: "04:00" },
    { mode: "manual", fallbackDaysBefore: 0, fallbackTime: null },
    { mode: "manual", fallbackDaysBefore: 2, fallbackTime: "04:00" },
    { mode: "automatic", fallbackDaysBefore: 1, fallbackTime: "04:00" },
    { mode: "autre", fallbackDaysBefore: null, fallbackTime: null },
  ])("refuse de lire une ligne impossible : %j", (stored) => {
    expect(() => PlanArrestSetting.restore(stored, new Date())).toThrow(
      InvalidPlanArrestSettingError,
    );
  });
});
