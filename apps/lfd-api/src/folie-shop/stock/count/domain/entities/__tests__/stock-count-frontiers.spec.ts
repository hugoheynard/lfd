import { STOCK_QUANTITY_MAX } from "../../../../ledger/domain/stock-item-ref.js";
import {
  CountAlreadyCorrectedError,
  CountStatusError,
  MovedWhileCountedError,
  OwnCountApprovalError,
  UncountedLinesError,
} from "../../errors/count-errors.js";
import { countCovers } from "../count-coverage.js";
import { AT, by, finishing, later, opened, place, shelves } from "./count-fixtures.js";

const TEN = shelves({ "w-gen": { TEE: 10 } });
const TEE = { sku: "TEE", binCode: "GENERAL" };
const scan = (scanId: string) => ({ scanId, binId: "w-gen", code: "TEE" });

/** Un inventaire terminé au-dessus du seuil : neuf comptées sur dix, par « ben », terminé par « ana ». */
function pending() {
  const count = opened(TEN);
  count.setCounted("e1", place("w-gen", "TEE"), 9, by("ben", TEN));
  count.finish(finishing(TEN, true));
  return count;
}

describe("StockCount — « le reste est absent » se mesure à la fin, pas à l'ouverture", () => {
  it("une ligne non comptée vaut zéro contre le solde du moment, pas contre l'attendu figé", () => {
    const count = opened(TEN);
    // Dix pièces à l'ouverture, un transfert en emporte quatre avant la fin.
    const afterShipment = shelves({ "w-gen": { TEE: 6 } });
    count.finish(finishing(afterShipment, false, true));
    expect(count.gaps).toEqual([{ binId: "w-gen", sku: "TEE", delta: -6 }]);
  });

  it("un stock déjà tombé à zéro n'a plus rien à retirer : aucun écart, validé", () => {
    const count = opened(TEN);
    count.finish(finishing(shelves({ "w-gen": { TEE: 0 } }), false, true));
    expect(count.gaps).toEqual([]);
    expect(count.status).toBe("validated");
  });

  it("confirmer l'absence ne passe pas outre une autre ligne dont le solde a bougé", () => {
    const both = shelves({ "w-gen": { TEE: 10 }, "w-a1": { TEE: 2 } });
    const count = opened(both);
    count.record(scan("a"), TEE, by("ben", both));
    count.record(scan("b"), TEE, by("ben", shelves({ "w-gen": { TEE: 9 }, "w-a1": { TEE: 2 } })));
    // A-1 n'est pas comptée et son absence est confirmée ; GENERAL a bougé en cours de route.
    expect(() => {
      count.finish(finishing(both, false, true));
    }).toThrow(MovedWhileCountedError);
    expect(() => {
      count.finish(finishing(both, false, true));
    }).toThrow(/« TEE \(GENERAL\) »/);
  });
});

describe("StockCount — un zéro compté n'est pas une ligne non comptée", () => {
  it("zéro posé est une affirmation, sans confirmation d'absence ; non compté est refusé", () => {
    const affirmed = opened(TEN);
    affirmed.setCounted("e1", place("w-gen", "TEE"), 0, by("ben", TEN));
    affirmed.finish(finishing(TEN));
    expect(affirmed.gaps).toEqual([{ binId: "w-gen", sku: "TEE", delta: -10 }]);

    expect(() => {
      opened(TEN).finish(finishing(TEN));
    }).toThrow(UncountedLinesError);
  });

  it("accepte le plus grand entier que le registre porte", () => {
    const count = opened(TEN);
    count.setCounted("e1", place("w-gen", "TEE"), STOCK_QUANTITY_MAX, by("ben", TEN));
    expect(count.lines[0]?.counted).toBe(STOCK_QUANTITY_MAX);
  });
});

describe("StockCount — deux inventaires sur la même étagère", () => {
  it("une correction écrite entre deux lectures fait recompter la ligne, même si le solde revient", () => {
    const count = opened(TEN);
    count.record(scan("a"), TEE, by("ben", TEN));
    // Même solde, mais un autre inventaire a écrit un ajustement ici entre-temps.
    count.record(scan("b"), TEE, by("ben", shelves({ "w-gen": { TEE: 10 } }, 1)));
    expect(count.lines[0]?.moved).toBe(true);
    expect(() => {
      count.finish(finishing(shelves({ "w-gen": { TEE: 10 } }, 1)));
    }).toThrow(MovedWhileCountedError);
  });

  it("approuver refuse un écart qu'un autre inventaire a corrigé depuis, et rien ne change", () => {
    const waiting = pending();
    const corrected = shelves({ "w-gen": { TEE: 9 } }, 1);
    expect(() => {
      waiting.approve(by("dan", corrected));
    }).toThrow(CountAlreadyCorrectedError);
    expect(waiting.status).toBe("pending_approval");
    expect(waiting.toPersistence()).toMatchObject({ approvedBy: null, validatedAt: null });
  });
});

describe("StockCount — les quatre yeux, jusque dans les détours", () => {
  it("qui a écarté un code inconnu a touché à l'inventaire : il ne l'approuve pas", () => {
    const count = opened(TEN);
    count.record(
      { scanId: "x", binId: "w-gen", code: "???" },
      { sku: null, binCode: "GENERAL" },
      by("ben", TEN),
    );
    count.dismissScan("x", "cléo", AT);
    count.setCounted("e1", place("w-gen", "TEE"), 9, by("ben", TEN));
    count.finish(finishing(TEN, true));
    expect(() => {
      count.approve(by("cléo", TEN));
    }).toThrow(OwnCountApprovalError);
  });

  it("qui recompte après un renvoi ne peut pas approuver ; une autre personne le peut", () => {
    const count = pending();
    count.sendBack("Recomptez.");
    count.setCounted("e2", place("w-gen", "TEE"), 9, by("eve", TEN));
    count.finish(finishing(TEN, true));
    expect(() => {
      count.approve(by("eve", TEN));
    }).toThrow(OwnCountApprovalError);
    count.approve(by("dan", TEN));
    expect(count.status).toBe("validated");
  });

  it("un inventaire renvoyé au comptage ne s'approuve pas avant d'être terminé de nouveau", () => {
    const count = pending();
    count.sendBack("Recomptez.");
    expect(() => {
      count.approve(by("dan", TEN));
    }).toThrow(CountStatusError);
  });
});

describe("StockCount — un inventaire validé est clos", () => {
  it("ne s'abandonne plus, ne se renvoie plus, ne s'approuve plus", () => {
    const done = opened(TEN);
    done.setCounted("e1", place("w-gen", "TEE"), 10, by("ben", TEN));
    done.finish(finishing(TEN));
    expect(done.status).toBe("validated");
    expect(() => {
      done.cancel(AT);
    }).toThrow(CountStatusError);
    expect(() => done.sendBack("Recomptez.")).toThrow(CountStatusError);
    expect(() => {
      done.approve(by("dan", TEN));
    }).toThrow(CountStatusError);
  });
});

describe("StockCount — un article demandé par son nom", () => {
  it("présent à deux adresses, il n'a pas de ligne d'absent en plus", () => {
    const book = shelves({ "w-a1": { TEE: 2 }, "w-gen": { TEE: 3 } });
    const count = opened(book, { kind: "items", skus: ["TEE"] });
    expect(count.lines.map((line) => [line.binCode, line.expected])).toEqual([
      ["A-1", 2],
      ["GENERAL", 3],
    ]);
  });

  it("à zéro partout, il est absent : sa ligne naît à l'adresse de naissance", () => {
    const empty = shelves({ "w-a1": { TEE: 0 } });
    const count = opened(empty, { kind: "items", skus: ["TEE"] });
    expect(count.lines.map((line) => [line.binCode, line.expected])).toEqual([["GENERAL", 0]]);
  });
});

describe("countCovers — les bords d'une couverture", () => {
  const BINS = ["w-gen", "w-a1"];
  const TWO = shelves({ "w-gen": { TEE: 10 }, "w-a1": { TEE: 2 } });

  it("une ligne pas encore comptée ne couvre rien", () => {
    expect(countCovers(opened(TWO).toPersistence(), "TEE", BINS, TWO, AT)).toBe(false);
  });

  it("une adresse comptée avant la vente suffit à refuser, l'autre eût-elle été comptée après", () => {
    const count = opened(TWO);
    count.setCounted("e1", place("w-gen", "TEE"), 10, by("ben", TWO, later(10)));
    count.setCounted("e2", place("w-a1", "TEE"), 2, by("ben", TWO, later(2)));
    const state = count.toPersistence();
    expect(countCovers(state, "TEE", BINS, TWO, later(5))).toBe(false);
    expect(countCovers(state, "TEE", BINS, TWO, later(1))).toBe(true);
  });

  it("une adresse hors service n'a pas à être comptée pour couvrir l'emplacement", () => {
    const count = opened(TEN, { kind: "bins", binIds: ["w-gen"] });
    count.setCounted("e1", place("w-gen", "TEE"), 10, by("ben", TEN, later(10)));
    const state = count.toPersistence();
    expect(countCovers(state, "TEE", ["w-gen"], TEN, later(5))).toBe(true);
    expect(countCovers(state, "TEE", BINS, TEN, later(5))).toBe(false);
  });
});
