import type { SheetLine, SheetLineOption } from "../../entities/packing-sheet.snapshot.js";
import { MissingOptionsRefusedError } from "../../errors/packing-missing-options-errors.js";
import { PackingLineNotFoundError } from "../../errors/packing-station-errors.js";
import { missingOptionsOf, optionsAtBin } from "../missing-options.js";

const sliced = (quantity: number, choiceLabel = "tranché"): SheetLineOption => ({
  groupName: "Tranchage",
  choiceLabel,
  quantity,
});

function bread(
  quantity: number,
  options: readonly SheetLineOption[],
  over: Partial<SheetLine> = {},
): SheetLine {
  return {
    sku: "PAI",
    productName: "Pain de campagne",
    quantity,
    saleUnit: "piece",
    packed: null,
    options,
    ...over,
  };
}

const say = (line: SheetLine, packed: number, options: readonly SheetLineOption[]) =>
  missingOptionsOf("ORD-1", [{ line, packed }], [{ sku: line.sku, options }]);

describe("missingOptionsOf — ce que le coliseur dit des pièces manquantes", () => {
  it("4 pains dont 2 tranchés, 1 manque : il était tranché, ou il ne l'était pas", () => {
    const line = bread(4, [sliced(2)]);

    expect(say(line, 3, [sliced(1)]).get("PAI")).toEqual([sliced(1)]);
    expect(say(line, 3, []).get("PAI")).toEqual([]);
  });

  it("un article tu ne dit rien : la règle d'office s'appliquera", () => {
    expect(
      missingOptionsOf("ORD-1", [{ line: bread(4, [sliced(2)]), packed: 3 }], []).has("PAI"),
    ).toBe(false);
  });

  it.each([
    ["plus d'options que de pièces manquantes", bread(4, [sliced(2)]), 3, [sliced(2)]],
    ["plus que la ligne n'en porte", bread(4, [sliced(1)]), 2, [sliced(2)]],
    ["celles qui restent ne tiennent pas au bac", bread(4, [sliced(4)]), 3, []],
    ["un choix que la ligne ne porte pas", bread(4, [sliced(2)]), 3, [sliced(1, "en dés")]],
    ["un choix cité deux fois", bread(4, [sliced(2)]), 2, [sliced(1), sliced(1)]],
    ["une quantité nulle", bread(4, [sliced(2)]), 3, [sliced(0)]],
    ["rien ne manque", bread(4, [sliced(2)]), 4, []],
    ["au poids", bread(1200, [sliced(1200)], { saleUnit: "weight" }), 800, []],
  ])("refuse : %s", (_case, line, packed, options) => {
    expect(() => say(line, packed, options)).toThrow(MissingOptionsRefusedError);
  });

  it("les choix d'un même groupe se comptent ensemble", () => {
    const line = bread(4, [sliced(2), sliced(2, "en dés")]);

    expect(() => say(line, 2, [sliced(2), sliced(1, "en dés")])).toThrow(
      MissingOptionsRefusedError,
    );
    expect(say(line, 2, [sliced(1), sliced(1, "en dés")]).get("PAI")).toHaveLength(2);
  });

  it("refuse un article absent de la feuille", () => {
    expect(() => missingOptionsOf("ORD-1", [], [{ sku: "X", options: [] }])).toThrow(
      PackingLineNotFoundError,
    );
  });
});

describe("optionsAtBin — ce qui reste au bac", () => {
  it("retire les options des pièces manquantes, et le choix tombé à zéro", () => {
    expect(optionsAtBin([sliced(2)], [sliced(1)])).toEqual([sliced(1)]);
    expect(optionsAtBin([sliced(1)], [sliced(1)])).toEqual([]);
    expect(optionsAtBin([sliced(2)], [])).toEqual([sliced(2)]);
  });
});
