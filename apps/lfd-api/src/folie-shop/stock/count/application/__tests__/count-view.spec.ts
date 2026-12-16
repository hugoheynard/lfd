import { StockValue } from "../../../ledger/domain/entities/stock-value.js";
import type { SourceMovement } from "../../../ledger/domain/ports/source-movements.reader.js";
import type { CountDetail } from "../../domain/ports/stock-count.reader.js";
import {
  by,
  finishing,
  opened,
  place,
  shelves,
} from "../../domain/entities/__tests__/count-fixtures.js";
import { countValueView, countView } from "../count-view.js";

const TEN = shelves({ "w-gen": { TEE: 10 } });
const LOCATION = { id: "w", name: "Entrepôt", kind: "warehouse" } as const;

/** Dix pièces pour dix euros : une pièce vaut 100 000 millicentimes au coût moyen. */
const values = new Map([
  [
    "TEE",
    StockValue.rehydrate({
      ...{ itemRef: "TEE", quantity: 10, valueMillicents: 1_000_000n },
      lastAverageMillicents: null,
    }),
  ],
]);

/** Un inventaire où l'on a compté neuf pièces sur dix : un écart de moins une pièce. */
function detail(overThreshold: boolean): CountDetail {
  const count = opened(TEN);
  count.setCounted("e1", place("w-gen", "TEE"), 9, by("ben", TEN));
  count.finish(finishing(TEN, overThreshold));
  return { state: count.toPersistence(), location: LOCATION };
}

const leg = (valueMillicents: bigint, over: Partial<SourceMovement> = {}): SourceMovement => ({
  ...{ locationId: "w", binId: "w-gen", itemRef: "TEE", reason: "count_adjust", delta: -1 },
  valueMillicents,
  ...over,
});

describe("countValueView — ce qu'un inventaire vaut", () => {
  it("à approuver, l'écart se pèse au coût moyen du moment, signé", () => {
    const view = countValueView(detail(true), values, []);
    expect(view.status).toBe("pending_approval");
    expect(view.gaps).toMatchObject([
      { sku: "TEE", binCode: "GENERAL", valueMillicents: -100_000n },
    ]);
    expect(view.absoluteMillicents).toBe(100_000n);
  });

  it("validé, c'est le registre qui parle, jambe par jambe, pas le coût moyen du moment", () => {
    // L'écart a été imputé à l'entrepôt puis à l'en-ligne : deux jambes, 110 000 en tout.
    const legs = [leg(-90_000n), leg(-20_000n, { locationId: "o" })];
    const view = countValueView(detail(false), values, legs);
    expect(view.status).toBe("validated");
    expect(view.gaps[0]?.valueMillicents).toBe(-110_000n);
    expect(view.absoluteMillicents).toBe(110_000n);
  });

  it("validé, les jambes d'une autre adresse ou d'un autre article ne sont pas les siennes", () => {
    const legs = [leg(-90_000n), leg(-5n, { binId: "w-a1" }), leg(-7n, { itemRef: "CAP" })];
    expect(countValueView(detail(false), values, legs).gaps[0]?.valueMillicents).toBe(-90_000n);
  });

  it("validé sans aucune jambe au registre, l'écart ne vaut rien : on ne recalcule pas", () => {
    expect(countValueView(detail(false), values, []).gaps[0]?.valueMillicents).toBe(0n);
  });

  it("un article jamais valorisé est dit tel, et pèse zéro", () => {
    const view = countValueView(detail(true), new Map(), []);
    expect(view.gaps[0]).toMatchObject({ unvalued: true, valueMillicents: 0n });
  });
});

describe("countView — ce que lit celui qui compte", () => {
  it("ne porte aucune valeur : des pièces, des écarts, et ce qui est à recompter", () => {
    const view = countView(detail(true));
    const keys = [...Object.keys(view), ...view.lines.flatMap((line) => Object.keys(line))];
    expect(keys.filter((key) => /value|millicent|cost/i.test(key))).toEqual([]);
    expect(view.lines).toEqual([
      {
        binId: "w-gen",
        binCode: "GENERAL",
        sku: "TEE",
        expected: 10,
        counted: 9,
        gap: -1,
        toRecount: false,
        recountReason: null,
      },
    ]);
  });

  it("une ligne pas encore comptée n'a pas d'écart : null, jamais zéro", () => {
    const view = countView({ state: opened(TEN).toPersistence(), location: LOCATION });
    expect(view.lines[0]).toMatchObject({ counted: null, gap: null });
  });
});
