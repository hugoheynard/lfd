import { InHouseMonthInvalidError } from "../../errors/in-house-pointage-errors.js";
import { InHouseMonth } from "../in-house-month.js";

/** Des mois de calendrier, comparés entre eux seulement : jamais à l'horloge. */
describe("InHouseMonth — le mois civil du pointage d'un restaurant", () => {
  it("borne le mois par ses premiers jours, le suivant exclu", () => {
    const month = InHouseMonth.of("2026-03");

    expect(month).toMatchObject({ key: "2026-03", fromDay: "2026-03-01", toDay: "2026-04-01" });
  });

  it("passe décembre à janvier de l'année suivante", () => {
    expect(InHouseMonth.of("2026-12").toDay).toBe("2027-01-01");
  });

  it("dit si un jour tombe dans le mois, le dernier compris, le 1er suivant non", () => {
    const month = InHouseMonth.of("2026-02");

    expect(month.contains("2026-02-01")).toBe(true);
    expect(month.contains("2026-02-28")).toBe(true);
    expect(month.contains("2026-03-01")).toBe(false);
    expect(month.contains("2026-01-31")).toBe(false);
  });

  it.each(["2026-13", "2026-3", "mars", "2026-03-01", ""])("refuse « %s »", (key) => {
    expect(() => InHouseMonth.of(key)).toThrow(InHouseMonthInvalidError);
  });
});
