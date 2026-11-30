import { AfterTheFactDeclarationError } from "../../errors/handover-errors.js";
import {
  AFTER_THE_FACT_REASON_MAX,
  HandoverAfterTheFact,
  plannedInstant,
} from "../handover-after-the-fact.js";

/**
 * Les bornes d'un retrait enregistré après coup : on n'invente jamais une
 * heure, et celle qu'on déclare est passée sans précéder la passation.
 * Dates absolues comparées entre elles seulement, jamais à l'horloge.
 */
const PLACED_AT = new Date("2026-11-20T09:00:00.000Z");
const RECORDED_AT = new Date("2026-11-23T10:00:00.000Z");
const REASON = "Scan raté — le lecteur était en panne";

describe("HandoverAfterTheFact.declare", () => {
  it("sans heure ni jour prévu : le retrait est daté de l'enregistrement, heure non connue", () => {
    const { handedOverAt, afterTheFact } = HandoverAfterTheFact.declare(
      { handedOverAt: null, reason: REASON },
      RECORDED_AT,
      PLACED_AT,
      null,
    );

    expect(handedOverAt).toBe(RECORDED_AT);
    expect(afterTheFact).toMatchObject({
      recordedAt: RECORDED_AT,
      reason: REASON,
      timeKnown: false,
    });
  });

  it("sans heure : le retrait est daté du début du jour prévu, à Paris, heure non connue", () => {
    const { handedOverAt, afterTheFact } = HandoverAfterTheFact.declare(
      { handedOverAt: null, reason: REASON },
      RECORDED_AT,
      PLACED_AT,
      new Date("2026-11-21T00:00:00.000Z"),
    );

    expect(handedOverAt).toEqual(new Date("2026-11-20T23:00:00.000Z"));
    expect(afterTheFact.timeKnown).toBe(false);
  });

  it("jour prévu le jour de la passation : jamais avant la passation", () => {
    expect(plannedInstant(new Date("2026-11-20T00:00:00.000Z"), PLACED_AT, RECORDED_AT)).toEqual(
      PLACED_AT,
    );
  });

  it("jour prévu à venir : jamais après l'enregistrement", () => {
    expect(plannedInstant(new Date("2026-11-30T00:00:00.000Z"), PLACED_AT, RECORDED_AT)).toEqual(
      RECORDED_AT,
    );
  });

  it("avec une heure passée et après la passation : elle est gravée, heure connue", () => {
    const declared = new Date("2026-11-22T15:00:00.000Z");

    const { handedOverAt, afterTheFact } = HandoverAfterTheFact.declare(
      { handedOverAt: declared, reason: REASON },
      RECORDED_AT,
      PLACED_AT,
      null,
    );

    expect(handedOverAt).toBe(declared);
    expect(afterTheFact.timeKnown).toBe(true);
    expect(afterTheFact.recordedAt).toBe(RECORDED_AT);
  });

  it("les bornes sont incluses : l'instant de la passation et celui de l'enregistrement passent", () => {
    for (const declared of [PLACED_AT, RECORDED_AT]) {
      expect(
        HandoverAfterTheFact.declare(
          { handedOverAt: declared, reason: REASON },
          RECORDED_AT,
          PLACED_AT,
          null,
        ).handedOverAt,
      ).toBe(declared);
    }
  });

  it("refuse une heure dans le futur, d'une milliseconde", () => {
    const declare = () =>
      HandoverAfterTheFact.declare(
        { handedOverAt: new Date(RECORDED_AT.getTime() + 1), reason: REASON },
        RECORDED_AT,
        PLACED_AT,
        null,
      );

    expect(declare).toThrow(AfterTheFactDeclarationError);
    expect(declare).toThrow(/dans le futur/u);
  });

  it("refuse une heure antérieure à la passation, d'une milliseconde", () => {
    const declare = () =>
      HandoverAfterTheFact.declare(
        { handedOverAt: new Date(PLACED_AT.getTime() - 1), reason: REASON },
        RECORDED_AT,
        PLACED_AT,
        null,
      );

    expect(declare).toThrow(AfterTheFactDeclarationError);
    expect(declare).toThrow(/antérieure à la passation/u);
  });

  it("refuse un motif vide ou fait d'espaces, avec ou sans heure", () => {
    for (const handedOverAt of [null, RECORDED_AT]) {
      expect(() =>
        HandoverAfterTheFact.declare({ handedOverAt, reason: "   " }, RECORDED_AT, PLACED_AT, null),
      ).toThrow(/demande son motif/u);
    }
  });

  it("garde le motif sans ses espaces de bord, et le borne à sa longueur", () => {
    const longest = "a".repeat(AFTER_THE_FACT_REASON_MAX);
    expect(
      HandoverAfterTheFact.declare(
        { handedOverAt: null, reason: `  ${longest}  ` },
        RECORDED_AT,
        PLACED_AT,
        null,
      ).afterTheFact.reason,
    ).toBe(longest);
    expect(() =>
      HandoverAfterTheFact.declare(
        { handedOverAt: null, reason: `${longest}a` },
        RECORDED_AT,
        PLACED_AT,
        null,
      ),
    ).toThrow(/dépasse 500 caractères/u);
  });
});
