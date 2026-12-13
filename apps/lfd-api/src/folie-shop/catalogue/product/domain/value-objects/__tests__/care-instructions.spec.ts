import { InvalidCareInstructionsError } from "../../errors/garment-errors.js";
import { CARE_SYMBOL_CODES, CARE_SYMBOLS, CareInstructions } from "../care-instructions.js";

describe("CareInstructions", () => {
  it("range les symboles dans l'ordre de l'étiquette, quel que soit l'ordre saisi", () => {
    const care = CareInstructions.of(["do_not_iron", "wash_30", "do_not_tumble_dry"]);

    expect(care.symbols).toEqual(["wash_30", "do_not_tumble_dry", "do_not_iron"]);
    expect(care.labels).toEqual(["lavage à 30 °C", "ne pas sécher en tambour", "ne pas repasser"]);
    expect(care.equals(CareInstructions.of(["wash_30", "do_not_iron", "do_not_tumble_dry"]))).toBe(
      true,
    );
  });

  it("vide : rien de dit", () => {
    expect(CareInstructions.of([]).equals(CareInstructions.NONE)).toBe(true);
  });

  it("refuse deux symboles de la même famille, en les nommant", () => {
    expect(() => CareInstructions.of(["wash_30", "wash_60"])).toThrow(
      "lavage à 30 °C, lavage à 60 °C",
    );
    expect(() => CareInstructions.of(["iron_low", "do_not_iron"])).toThrow(
      InvalidCareInstructionsError,
    );
  });

  it("refuse le même symbole deux fois", () => {
    expect(() => CareInstructions.of(["wash_30", "wash_30"])).toThrow(InvalidCareInstructionsError);
  });

  it("refuse un symbole hors de la liste", () => {
    expect(() => CareInstructions.of(["wash_95"])).toThrow("« wash_95 » n'est pas un symbole");
  });

  it("couvre les cinq familles de l'étiquette", () => {
    const families = new Set(CARE_SYMBOL_CODES.map((code) => CARE_SYMBOLS[code].family));

    expect([...families]).toEqual(["washing", "bleaching", "drying", "ironing", "professional"]);
  });

  it("accepte un symbole de chacune des cinq familles, rangés dans l'ordre de l'étiquette", () => {
    const care = CareInstructions.of([
      "dry_clean",
      "iron_low",
      "tumble_dry_low",
      "do_not_bleach",
      "hand_wash",
    ]);

    expect(care.symbols).toEqual([
      "hand_wash",
      "do_not_bleach",
      "tumble_dry_low",
      "iron_low",
      "dry_clean",
    ]);
  });

  it("accepte chaque symbole de la liste, seul", () => {
    for (const code of CARE_SYMBOL_CODES) {
      expect(CareInstructions.of([code]).symbols).toEqual([code]);
    }
  });

  it("refuse tout couple de deux symboles distincts d'une même famille, et accepte tout couple de familles différentes", () => {
    for (const a of CARE_SYMBOL_CODES) {
      for (const b of CARE_SYMBOL_CODES) {
        if (a === b) {
          continue;
        }
        if (CARE_SYMBOLS[a].family === CARE_SYMBOLS[b].family) {
          expect(() => CareInstructions.of([a, b])).toThrow(InvalidCareInstructionsError);
        } else {
          expect(CareInstructions.of([a, b]).symbols).toHaveLength(2);
        }
      }
    }
  });

  it("refuse un code inconnu même noyé parmi des codes justes, et ne devine ni casse ni blanc", () => {
    expect(() => CareInstructions.of(["wash_30", "wash_95"])).toThrow(InvalidCareInstructionsError);
    expect(() => CareInstructions.of(["WASH_30"])).toThrow(InvalidCareInstructionsError);
    expect(() => CareInstructions.of([" wash_30"])).toThrow(InvalidCareInstructionsError);
    expect(() => CareInstructions.of([""])).toThrow(InvalidCareInstructionsError);
  });

  it("deux entretiens différents ne sont pas égaux, et le vide diffère d'un symbole", () => {
    expect(CareInstructions.of(["wash_30"]).equals(CareInstructions.of(["wash_40"]))).toBe(false);
    expect(CareInstructions.of(["wash_30"]).equals(CareInstructions.NONE)).toBe(false);
  });
});
