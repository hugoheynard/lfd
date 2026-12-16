import {
  CountAlreadyCorrectedError,
  CountLineNotFoundError,
  CountNoLongerCoveredError,
  CountScanNotSetAsideError,
  CountScansSetAsideError,
  CountStatusError,
  EmptyCountScopeError,
  InvalidCountedError,
  MovedWhileCountedError,
  OnlineCountError,
  OutOfCountScopeError,
  OwnCountApprovalError,
  SendBackReasonMissingError,
  TransitCountError,
  UncountedLinesError,
} from "../../errors/count-errors.js";
import { StockBinNotFoundError } from "../../../../location/domain/errors/location-errors.js";
import { countCovers } from "../count-coverage.js";
import { StockCount } from "../stock-count.js";
import { AT, by, countPlaces, finishing, later, opened, place, shelves } from "./count-fixtures.js";

const TEN = shelves({ "w-gen": { TEE: 10 } });

/** Un inventaire terminé au-dessus du seuil : neuf comptées sur dix. */
function pending(): StockCount {
  const count = opened(TEN);
  count.setCounted("e1", place("w-gen", "TEE"), 9, by("ben", TEN));
  count.finish(finishing(TEN, true));
  return count;
}

describe("StockCount — ouvrir", () => {
  it("a une ligne par étagère où le système croit quelque chose, l'attendu figé", () => {
    const count = opened(shelves({ "w-a1": { TEE: 2 }, "w-gen": { TEE: 3, CAP: 0 } }));
    expect(count.lines.map((line) => [line.binCode, line.sku, line.expected])).toEqual([
      ["A-1", "TEE", 2],
      ["GENERAL", "TEE", 3],
    ]);
  });

  it("ne garde que les articles demandés ; un article introuvable a sa ligne, à zéro", () => {
    const count = opened(TEN, { kind: "items", skus: ["CAP", "TEE", "CAP"] });
    expect(count.scope).toEqual({ kind: "items", skus: ["CAP", "TEE"] });
    expect(count.lines.map((line) => [line.sku, line.binCode, line.expected])).toEqual([
      ["CAP", "GENERAL", 0],
      ["TEE", "GENERAL", 10],
    ]);
  });

  it("ne garde que les adresses demandées", () => {
    const book = shelves({ "w-a1": { TEE: 2 }, "w-gen": { TEE: 3 } });
    expect(opened(book, { kind: "bins", binIds: ["w-a1"] }).lines).toHaveLength(1);
  });

  it("refuse l'en-ligne en nommant son entrepôt, le transit, un périmètre vide ou d'ailleurs", () => {
    const { online, transit } = countPlaces();
    const open = (location: typeof online) =>
      StockCount.open({
        ...{ id: "c", reference: "INV-2000-0001", hostName: "Entrepôt de Lyon" },
        ...{ location, scope: { kind: "all" } as const, book: TEN, by: "ana", at: AT },
      });
    expect(() => open(online)).toThrow(OnlineCountError);
    expect(() => open(online)).toThrow(/Entrepôt de Lyon/);
    expect(() => open(transit)).toThrow(TransitCountError);
    expect(() => opened(TEN, { kind: "items", skus: [] })).toThrow(EmptyCountScopeError);
    expect(() => opened(TEN, { kind: "bins", binIds: ["s-gen"] })).toThrow(StockBinNotFoundError);
  });
});

describe("StockCount — compter sans corriger deux fois", () => {
  const scan = (scanId: string) => ({ scanId, binId: "w-gen", code: "TEE" });
  const TEE = { sku: "TEE", binCode: "GENERAL" };

  it("mesure l'écart contre le solde du moment, pas celui de l'ouverture", () => {
    const count = opened(TEN);
    const afterShipment = shelves({ "w-gen": { TEE: 6 } });
    count.setCounted("e1", place("w-gen", "TEE"), 6, by("ben", afterShipment));
    expect(count.gaps).toEqual([]);
  });

  it("garde l'écart constaté quand le stock bouge après le comptage", () => {
    const count = opened(TEN);
    count.setCounted("e1", place("w-gen", "TEE"), 9, by("ben", TEN));
    const afterShipment = shelves({ "w-gen": { TEE: 6 } });
    count.finish(finishing(afterShipment));
    expect(count.status).toBe("validated");
    expect(count.gaps).toEqual([{ binId: "w-gen", sku: "TEE", delta: -1 }]);
  });

  it("refuse de finir une ligne dont le solde a bougé entre deux lectures, même revenu", () => {
    const count = opened(TEN);
    count.record(scan("a"), TEE, by("ben", TEN));
    count.record(scan("b"), TEE, by("ben", shelves({ "w-gen": { TEE: 8 } })));
    count.record(scan("c"), TEE, by("ben", TEN));
    expect(() => {
      count.finish(finishing(TEN));
    }).toThrow(MovedWhileCountedError);
    expect(() => {
      count.finish(finishing(TEN));
    }).toThrow(/« TEE \(GENERAL\) »/);
  });

  it("recompter repart de zéro, au scan comme à la main", () => {
    const count = opened(TEN);
    const eight = shelves({ "w-gen": { TEE: 8 } });
    count.record(scan("a"), TEE, by("ben", TEN));
    count.record(scan("b"), TEE, by("ben", eight));
    count.recount("r", "w-gen", "TEE", { by: "ben", at: AT });
    expect(count.lines[0]).toMatchObject({ counted: null, moved: false, firstBalance: null });
    count.record(scan("c"), TEE, by("ben", eight));
    expect(count.lines[0]).toMatchObject({ counted: 1, firstBalance: 8, lastBalance: 8 });
    count.setCounted("e", place("w-gen", "TEE"), 8, by("ben", eight));
    count.finish(finishing(eight));
    expect(count.gaps).toEqual([]);
    expect(() => {
      opened(TEN).recount("r", "w-gen", "CAP", { by: "ben", at: AT });
    }).toThrow(CountLineNotFoundError);
  });

  it("refuse un écart qu'un autre inventaire a déjà corrigé", () => {
    const count = opened(TEN);
    count.setCounted("e1", place("w-gen", "TEE"), 8, by("ben", TEN));
    const corrected = shelves({ "w-gen": { TEE: 8 } }, 1);
    expect(() => {
      count.finish(finishing(corrected));
    }).toThrow(CountAlreadyCorrectedError);
  });

  it("refuse un écart que l'étagère ne couvre plus, jusqu'à la dernière pièce", () => {
    const counted = () => {
      const count = opened(TEN);
      count.setCounted("e1", place("w-gen", "TEE"), 7, by("ben", TEN));
      return count;
    };
    expect(() => {
      counted().finish(finishing(shelves({ "w-gen": { TEE: 2 } })));
    }).toThrow(CountNoLongerCoveredError);
    const exact = counted();
    exact.finish(finishing(shelves({ "w-gen": { TEE: 3 } })));
    expect(exact.status).toBe("validated");
  });
});

describe("StockCount — ce qu'on trouve, ce qui manque", () => {
  it("ajoute une pièce trouvée hors liste, dans le périmètre seulement", () => {
    const count = opened(TEN);
    count.setCounted("e1", place("w-a1", "CAP"), 2, by("ben", TEN));
    expect(count.gaps).toEqual([{ binId: "w-a1", sku: "CAP", delta: 2 }]);

    const items = opened(TEN, { kind: "items", skus: ["TEE"] });
    expect(() => {
      items.setCounted("e1", place("w-a1", "CAP"), 2, by("ben", TEN));
    }).toThrow(OutOfCountScopeError);
    items.setCounted("e2", place("w-a1", "TEE"), 1, by("ben", TEN));
    const bins = opened(TEN, { kind: "bins", binIds: ["w-gen"] });
    expect(() => {
      bins.record(
        { scanId: "a", binId: "w-a1", code: "TEE" },
        { sku: "TEE", binCode: "A-1" },
        {
          ...by("ben", TEN),
        },
      );
    }).toThrow(/« A-1 »/);
  });

  it("met un code inconnu de côté, qui retient la fin jusqu'à ce qu'on l'écarte", () => {
    const count = opened(TEN);
    count.record(
      { scanId: "x", binId: "w-gen", code: "???" },
      { sku: null, binCode: "GENERAL" },
      by("ben", TEN),
    );
    expect(() => {
      count.finish(finishing(TEN, false, true));
    }).toThrow(CountScansSetAsideError);
    expect(count.dismissScan("x", "ben", AT)).toBe("???");
    expect(() => count.dismissScan("x", "ben", AT)).toThrow(CountScanNotSetAsideError);
    count.finish(finishing(TEN, false, true));
    expect(count.dismissals).toHaveLength(1);
    expect(count.newEntries.map((entry) => entry.kind)).toEqual(["scan"]);
  });

  it("refuse une ligne oubliée en la nommant ; confirmée absente, elle vaut zéro", () => {
    const count = opened(TEN);
    expect(() => {
      count.finish(finishing(TEN));
    }).toThrow(UncountedLinesError);
    expect(count.skusAtStake).toEqual(new Set(["TEE"]));
    count.finish(finishing(TEN, false, true));
    expect(count.gaps).toEqual([{ binId: "w-gen", sku: "TEE", delta: -10 }]);
  });

  it.each([-1, 1.5, Number.NaN, 2_147_483_648])("refuse %p pièces", (pieces) => {
    expect(() => {
      opened(TEN).setCounted("e", place("w-gen", "TEE"), pieces, by("ben", TEN));
    }).toThrow(InvalidCountedError);
  });
});

describe("StockCount — les quatre yeux", () => {
  it("sans écart, rien ne s'approuve : le seuil n'est même pas consulté", () => {
    const count = opened(TEN);
    count.setCounted("e1", place("w-gen", "TEE"), 10, by("ben", TEN));
    count.finish(finishing(TEN, true));
    expect(count.status).toBe("validated");
  });

  it.each(["ana", "ben"])("%s a ouvert, compté ou terminé : approuver est refusé", (person) => {
    expect(() => {
      pending().approve(by(person, TEN));
    }).toThrow(OwnCountApprovalError);
  });

  it("qui a seulement terminé est écarté aussi, même après un renvoi au comptage", () => {
    const count = opened(TEN);
    count.setCounted("e1", place("w-gen", "TEE"), 9, by("ben", TEN));
    count.finish({ ...finishing(TEN, true), by: "cléo" });
    count.sendBack("Recomptez.");
    count.finish(finishing(TEN, true));
    expect(() => {
      count.approve(by("cléo", TEN));
    }).toThrow(OwnCountApprovalError);
  });

  it("une autre personne approuve, une fois", () => {
    const count = pending();
    count.approve(by("dan", TEN, later(5)));
    expect(count.toPersistence()).toMatchObject({
      status: "validated",
      approvedBy: "dan",
      validatedAt: later(5),
    });
    expect(() => {
      count.approve(by("eve", TEN));
    }).toThrow(CountStatusError);
  });

  it("le stock a fondu : approuver dit de renvoyer au comptage", () => {
    expect(() => {
      pending().approve(by("dan", shelves({ "w-gen": { TEE: 0 } })));
    }).toThrow(/Renvoyez-le au comptage/);
  });

  it("renvoyer garde les comptés, avec un motif", () => {
    const count = pending();
    expect(() => count.sendBack("  ")).toThrow(SendBackReasonMissingError);
    expect(() => count.sendBack("x".repeat(501))).toThrow(SendBackReasonMissingError);
    expect(count.sendBack(" Recomptez. ")).toBe("Recomptez.");
    expect(count.status).toBe("counting");
    expect(count.lines[0]?.counted).toBe(9);
    expect(() => count.sendBack("Encore.")).toThrow(CountStatusError);
  });
});

describe("StockCount — ses états", () => {
  it("s'abandonne tant qu'il n'est pas validé", () => {
    const counting = opened(TEN);
    counting.cancel(AT);
    const waiting = pending();
    waiting.cancel(AT);
    expect([counting.status, waiting.status]).toEqual(["cancelled", "cancelled"]);
    expect(() => {
      waiting.cancel(AT);
    }).toThrow(CountStatusError);
  });

  it("ne se compte plus une fois terminé, et le refus dit son état", () => {
    const count = pending();
    const gestures = [
      () => {
        count.setCounted("e", place("w-gen", "TEE"), 1, by("ben", TEN));
      },
      () => {
        count.recount("e", "w-gen", "TEE", { by: "ben", at: AT });
      },
      () => count.dismissScan("x", "ben", AT),
      () => {
        count.finish(finishing(TEN));
      },
    ];
    for (const gesture of gestures) {
      expect(gesture).toThrow(/à faire approuver/);
    }
  });
});

describe("countCovers — un inventaire qui a cherché partout", () => {
  const BINS = ["w-gen", "w-a1"];
  const counted = (scope: Parameters<typeof opened>[1], at = later(10)) => {
    const count = opened(TEN, scope);
    count.setCounted("e1", place("w-gen", "TEE"), 10, by("ben", TEN, at));
    return count.toPersistence();
  };

  it("couvre l'article s'il a compté partout après la vente", () => {
    expect(countCovers(counted({ kind: "all" }), "TEE", BINS, TEN, later(5))).toBe(true);
    const items = counted({ kind: "items", skus: ["TEE"] });
    expect(countCovers(items, "TEE", BINS, TEN, later(5))).toBe(true);
    const everyBin = counted({ kind: "bins", binIds: BINS });
    expect(countCovers(everyBin, "TEE", BINS, TEN, later(5))).toBe(true);
  });

  it("ne couvre pas : comptage d'avant la vente, autre article, une seule adresse", () => {
    expect(countCovers(counted({ kind: "all" }), "TEE", BINS, TEN, later(11))).toBe(false);
    const items = counted({ kind: "items", skus: ["TEE"] });
    expect(countCovers(items, "CAP", BINS, TEN, AT)).toBe(false);
    const oneBin = counted({ kind: "bins", binIds: ["w-gen"] });
    expect(countCovers(oneBin, "TEE", BINS, TEN, AT)).toBe(false);
  });

  it("ne couvre pas un article arrivé ailleurs depuis l'ouverture", () => {
    const arrived = shelves({ "w-gen": { TEE: 10 }, "w-a1": { TEE: 1 } });
    expect(countCovers(counted({ kind: "all" }), "TEE", BINS, arrived, AT)).toBe(false);
  });

  it("un article absent de partout est couvert si l'inventaire est ouvert après la vente", () => {
    const state = counted({ kind: "all" });
    expect(countCovers(state, "CAP", BINS, TEN, AT)).toBe(true);
    expect(countCovers(state, "CAP", BINS, TEN, later(1))).toBe(false);
  });
});
