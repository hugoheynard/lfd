import {
  PackingListEmptyError,
  PackingListUnresolvedError,
} from "../../errors/packing-list-errors.js";
import { correction, index, row } from "../../services/__tests__/packing-list-fixtures.js";
import { matchPackingList, type MatchedRow } from "../../services/match-packing-list.js";
import { PackingList } from "../packing-list.js";

const confirm = (rows: readonly MatchedRow[]) =>
  PackingList.confirm({
    id: "pl-1",
    shipmentId: "sh-1",
    supplierId: "sup-1",
    fileName: "liste.csv",
    importedAt: new Date(0),
    rows,
  });

describe("PackingList.confirm", () => {
  it("réunit les lignes d'un carton, et somme le conteneur par article de commande", () => {
    const rows = [
      row({ line: 2, carton: "C1", pieces: "40" }),
      row({ line: 3, carton: "C2", pieces: "30" }),
      row({ line: 4, carton: "C1", pieces: "5", code: "TEE-S" }),
    ];
    const list = confirm(matchPackingList(rows, index(), []));
    expect(list.toPersistence().cartons).toEqual([
      {
        number: "C1",
        contents: [
          { orderItemId: "mug-old", pieces: 40 },
          { orderItemId: "tee-s", pieces: 5 },
        ],
      },
      {
        number: "C2",
        contents: [
          { orderItemId: "mug-old", pieces: 20 },
          { orderItemId: "mug-new", pieces: 10 },
        ],
      },
    ]);
    expect(list.contents.map(({ item, pieces }) => [item.orderItemId, pieces])).toEqual([
      ["mug-old", 60],
      ["mug-new", 10],
      ["tee-s", 5],
    ]);
    expect(list.pieces).toBe(75);
  });

  it("refuse tant qu'une ligne ne se rattache pas, et la nomme", () => {
    const rows = matchPackingList([row(), row({ line: 7, code: "VASE" })], index(), []);
    expect(() => confirm(rows)).toThrow(PackingListUnresolvedError);
    expect(() => confirm(rows)).toThrow(/ligne 7/);
  });

  it("refuse une liste dont tout est écarté", () => {
    const rows = matchPackingList([row()], index(), [correction({ discarded: true })]);
    expect(() => confirm(rows)).toThrow(PackingListEmptyError);
  });
});
