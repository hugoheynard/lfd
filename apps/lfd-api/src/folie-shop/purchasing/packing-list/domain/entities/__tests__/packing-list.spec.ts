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
    format: "csv",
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

describe("PackingList.confirm : refus et écarts", () => {
  it("une ligne écartée ne bloque pas la confirmation et n'entre dans aucun carton", () => {
    const rows = [
      row({ line: 2, carton: "C1", pieces: "10" }),
      row({ line: 3, carton: "C9", pieces: "n/a", code: "TOTAL" }),
    ];
    const list = confirm(
      matchPackingList(rows, index(), [correction({ line: 3, discarded: true })]),
    );
    expect(list.toPersistence().cartons.map(({ number }) => number)).toEqual(["C1"]);
    expect(list.pieces).toBe(10);
  });

  it("nomme au plus dix lignes mais en compte toutes", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row({ line: i + 2, code: "VASE" }));
    expect(() => confirm(matchPackingList(rows, index(), []))).toThrow(
      "12 ligne(s) ne se rattachent pas encore (ligne 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)",
    );
  });

  it("garde les cartons dans l'ordre du fichier, et range le fichier sous son identifiant", () => {
    const rows = [
      row({ line: 2, carton: "C2", pieces: "1" }),
      row({ line: 3, carton: "C1", pieces: "1" }),
      row({ line: 4, carton: "C2", pieces: "1" }),
    ];
    const list = confirm(matchPackingList(rows, index(), []));
    expect(list.toPersistence().cartons.map(({ number }) => number)).toEqual(["C2", "C1"]);
    expect(list.storageKey).toBe("folie-shop/packing-lists/pl-1.csv");
  });

  it("un problème l'emporte sur un vide : une ligne en problème est nommée avant d'écarter tout", () => {
    const rows = [row({ line: 2, code: "VASE" }), row({ line: 3 })];
    expect(() =>
      confirm(matchPackingList(rows, index(), [correction({ line: 3, discarded: true })])),
    ).toThrow(PackingListUnresolvedError);
  });
});
