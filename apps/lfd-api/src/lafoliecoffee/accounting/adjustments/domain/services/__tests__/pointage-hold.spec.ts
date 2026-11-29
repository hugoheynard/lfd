import { localToInstant } from "@lfd/contracts";

import { heldForPointage, holdIsOn, type PointageHold } from "../pointage-hold.js";

/**
 * La règle du blocage : les jours sont le SUJET du test et ne se comparent
 * qu'entre eux (CLAUDE.md, § 5, l'exception étroite).
 */
function parisInstant(day: string, time: string): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new RangeError(day);
  }
  return instant;
}

/** Allumé le 10 mars à 23h30, Paris : le jour de mise en service est le 10. */
const ON: PointageHold = { holds: true, enabledFrom: parisInstant("2026-03-10", "23:30") };
const OFF: PointageHold = { ...ON, holds: false };

describe("heldForPointage — ce bon retient-il la facture ?", () => {
  it("réglage absent ou éteint : jamais", () => {
    const standing = { settledOn: "2026-03-20", adjusted: true, pointed: false };

    expect(heldForPointage(standing, null)).toBe(false);
    expect(heldForPointage(standing, OFF)).toBe(false);
    expect(holdIsOn(null)).toBe(false);
    expect(holdIsOn(OFF)).toBe(false);
    expect(holdIsOn(ON)).toBe(true);
  });

  it("pointé : jamais", () => {
    expect(heldForPointage({ settledOn: "2026-03-20", adjusted: true, pointed: true }, ON)).toBe(
      false,
    );
  });

  it("soldé à partir du jour de Paris de la mise en service : oui, même plus tôt que l'heure", () => {
    expect(heldForPointage({ settledOn: "2026-03-10", adjusted: false, pointed: false }, ON)).toBe(
      true,
    );
  });

  it("soldé avant la mise en service, sans rattrapage : non — les mois passés ne sont pas retenus", () => {
    expect(heldForPointage({ settledOn: "2026-03-09", adjusted: false, pointed: false }, ON)).toBe(
      false,
    );
  });

  it("un rattrapage marque toujours le bon, même soldé avant la mise en service", () => {
    expect(heldForPointage({ settledOn: "2026-03-01", adjusted: true, pointed: false }, ON)).toBe(
      true,
    );
  });

  it("pas soldé, sans rattrapage : non", () => {
    expect(heldForPointage({ settledOn: null, adjusted: false, pointed: false }, ON)).toBe(false);
  });
});
