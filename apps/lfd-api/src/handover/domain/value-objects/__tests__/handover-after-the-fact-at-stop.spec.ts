import { AfterTheFactDeclarationError } from "../../errors/handover-errors.js";
import { HandoverAfterTheFact } from "../handover-after-the-fact.js";

/**
 * Les bornes d'une remise constatée après coup à l'arrêt d'une tournée
 * (`le-pointage-et-les-rattrapages.md`) : sans heure, le départ de la
 * tournée — un fait vrai —, jamais l'enregistrement ; une heure déclarée ne
 * précède ni la passation, ni ce départ. Dates absolues comparées entre elles
 * seulement, jamais à l'horloge.
 */
const PLACED_AT = new Date("2026-11-20T09:00:00.000Z");
const DEPARTED_AT = new Date("2026-11-22T06:30:00.000Z");
const RECORDED_AT = new Date("2026-11-24T10:00:00.000Z");
const REASON = "Scan raté — le téléphone était déchargé";

function declareAtStop(handedOverAt: Date | null, reason = REASON) {
  return HandoverAfterTheFact.declareAtStop(
    { handedOverAt, reason },
    RECORDED_AT,
    PLACED_AT,
    DEPARTED_AT,
  );
}

describe("HandoverAfterTheFact.declareAtStop", () => {
  it("🔴 sans heure : datée du départ de la tournée, heure non connue, enregistrée maintenant", () => {
    const { handedOverAt, afterTheFact } = declareAtStop(null);

    expect(handedOverAt).toBe(DEPARTED_AT);
    expect(afterTheFact).toMatchObject({
      recordedAt: RECORDED_AT,
      reason: REASON,
      timeKnown: false,
    });
  });

  it("avec une heure entre le départ et l'enregistrement : elle est gravée, heure connue", () => {
    const declared = new Date("2026-11-22T09:15:00.000Z");

    const { handedOverAt, afterTheFact } = declareAtStop(declared);

    expect(handedOverAt).toBe(declared);
    expect(afterTheFact.timeKnown).toBe(true);
  });

  it("les bornes sont incluses : l'instant du départ et celui de l'enregistrement passent", () => {
    for (const declared of [DEPARTED_AT, RECORDED_AT]) {
      expect(declareAtStop(declared).handedOverAt).toBe(declared);
    }
  });

  it("refuse une heure antérieure au départ, d'une milliseconde — même après la passation", () => {
    const refusal = () => declareAtStop(new Date(DEPARTED_AT.getTime() - 1));

    expect(refusal).toThrow(AfterTheFactDeclarationError);
    expect(refusal).toThrow(/antérieure au départ de la tournée/u);
  });

  it("une heure antérieure à la passation dit d'abord la passation", () => {
    expect(() => declareAtStop(new Date(PLACED_AT.getTime() - 1))).toThrow(
      /antérieure à la passation/u,
    );
  });

  it("refuse une heure dans le futur, d'une milliseconde", () => {
    expect(() => declareAtStop(new Date(RECORDED_AT.getTime() + 1))).toThrow(/dans le futur/u);
  });

  it("refuse un motif vide, avec ou sans heure", () => {
    for (const handedOverAt of [null, DEPARTED_AT]) {
      expect(() => declareAtStop(handedOverAt, "  ")).toThrow(/demande son motif/u);
    }
  });
});

describe("HandoverAfterTheFact.declare — le comptoir garde sa règle", () => {
  it("sans heure : toujours datée de l'enregistrement", () => {
    expect(
      HandoverAfterTheFact.declare(
        { handedOverAt: null, reason: REASON },
        RECORDED_AT,
        PLACED_AT,
        null,
      ).handedOverAt,
    ).toBe(RECORDED_AT);
  });
});
