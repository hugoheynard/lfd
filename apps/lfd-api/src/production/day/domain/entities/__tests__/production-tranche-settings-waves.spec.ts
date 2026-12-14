import { ProductionTrancheSettings } from "../production-tranche-settings.js";
import {
  DuplicateWaveLabelError,
  DuplicateWaveStartError,
  EmptyWavesError,
  InvalidWaveLabelError,
  InvalidWaveStartError,
  TooManyWavesError,
} from "../../errors/production-tranches-errors.js";

const MORNING = { label: "Matin", startsAt: "05:00" };
const AFTERNOON = { label: "Après-midi", startsAt: "12:00" };

describe("ProductionTrancheSettings — les vagues", () => {
  it("trie les vagues par heure de début, quel que soit l'ordre de saisie", () => {
    const settings = ProductionTrancheSettings.set("waves", [], [AFTERNOON, MORNING]);

    expect(settings.waves).toEqual([MORNING, AFTERNOON]);
  });

  it("nettoie les espaces autour d'un nom et d'une heure", () => {
    const settings = ProductionTrancheSettings.set(
      "waves",
      [],
      [{ label: "  Matin ", startsAt: " 05:00" }],
    );

    expect(settings.waves).toEqual([MORNING]);
  });

  it("range sur les heures de début, comme le mode fixe, et nomme chaque heure", () => {
    const settings = ProductionTrancheSettings.set("waves", ["07:00"], [AFTERNOON, MORNING]);

    expect(settings.rangingMode()).toBe("fixed");
    expect(settings.rangingTimes()).toEqual(["05:00", "12:00"]);
    expect(settings.trancheLabels()).toEqual({ "05:00": "Matin", "12:00": "Après-midi" });
  });

  it("hors du mode vagues, les vagues sont gardées mais ne rangent ni ne nomment rien", () => {
    const fixed = ProductionTrancheSettings.set("fixed", ["07:00"], [MORNING]);
    const computed = ProductionTrancheSettings.set("computed", ["07:00"], [MORNING]);

    expect(fixed.waves).toEqual([MORNING]);
    expect(fixed.rangingTimes()).toEqual(["07:00"]);
    expect(fixed.trancheLabels()).toEqual({});
    expect(computed.rangingMode()).toBe("computed");
    expect(computed.rangingTimes()).toEqual([]);
    expect(computed.trancheLabels()).toEqual({});
  });

  it("refuse le mode vagues sans aucune vague", () => {
    expect(() => ProductionTrancheSettings.set("waves", ["05:00"], [])).toThrow(EmptyWavesError);
  });

  it("relit tel quel un mode vagues sans vague déjà en base", () => {
    expect(ProductionTrancheSettings.restore("waves", [], []).waves).toEqual([]);
  });

  it.each(["", "   ", "x".repeat(31)])("refuse le nom de vague « %s »", (label) => {
    expect(() =>
      ProductionTrancheSettings.set("waves", [], [{ label, startsAt: "05:00" }]),
    ).toThrow(InvalidWaveLabelError);
  });

  it("admet un nom de trente caractères", () => {
    const label = "x".repeat(30);

    expect(
      ProductionTrancheSettings.set("waves", [], [{ label, startsAt: "05:00" }]).waves,
    ).toEqual([{ label, startsAt: "05:00" }]);
  });

  it.each(["5:00", "24:00", "midi"])("refuse l'heure de début « %s »", (startsAt) => {
    expect(() =>
      ProductionTrancheSettings.set("waves", [], [{ label: "Matin", startsAt }]),
    ).toThrow(InvalidWaveStartError);
  });

  it("refuse deux vagues du même nom, casse ignorée", () => {
    expect(() =>
      ProductionTrancheSettings.set("waves", [], [MORNING, { label: "matin", startsAt: "08:00" }]),
    ).toThrow(DuplicateWaveLabelError);
  });

  it("refuse deux vagues à la même heure", () => {
    expect(() =>
      ProductionTrancheSettings.set("waves", [], [MORNING, { label: "Aube", startsAt: "05:00" }]),
    ).toThrow(DuplicateWaveStartError);
  });

  it("admet huit vagues, refuse la neuvième", () => {
    const eight = Array.from({ length: 8 }, (_, index) => ({
      label: `Vague ${index + 1}`,
      startsAt: `0${index}:00`,
    }));

    expect(ProductionTrancheSettings.set("waves", [], eight).waves).toHaveLength(8);
    expect(() =>
      ProductionTrancheSettings.set(
        "waves",
        [],
        [...eight, { label: "Vague 9", startsAt: "09:00" }],
      ),
    ).toThrow(TooManyWavesError);
  });

  it("deux réglages qui ne diffèrent que par les vagues ne sont pas égaux", () => {
    const posed = ProductionTrancheSettings.set("waves", [], [MORNING, AFTERNOON]);

    expect(posed.equals(ProductionTrancheSettings.set("waves", [], [AFTERNOON, MORNING]))).toBe(
      true,
    );
    expect(posed.equals(ProductionTrancheSettings.set("waves", [], [MORNING]))).toBe(false);
    expect(
      posed.equals(
        ProductionTrancheSettings.set(
          "waves",
          [],
          [{ label: "Aube", startsAt: "05:00" }, AFTERNOON],
        ),
      ),
    ).toBe(false);
  });
});
