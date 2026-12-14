import {
  InvalidOrderMultipleError,
  MinQuantityOffOrderMultipleError,
} from "../../errors/order-multiple-errors.js";
import {
  NO_ORDER_MULTIPLES,
  ensureMinimumsOnMultiples,
  isEmptyOrderMultiples,
  orderMultiples,
  sameOrderMultiples,
} from "../order-multiples.js";

describe("orderMultiples — un multiple par audience, en pièces", () => {
  it("lit des entiers ≥ 2, et `null` pour « aucun multiple »", () => {
    expect(orderMultiples({ pro: 12, public: null })).toEqual({ pro: 12, public: null });
    expect(orderMultiples({ pro: 2, public: 6 })).toEqual({ pro: 2, public: 6 });
  });

  it("refuse 1, zéro, négatif et fractionnaire — en nommant la clientèle", () => {
    for (const bad of [1, 0, -12, 2.5, Number.NaN]) {
      expect(() => orderMultiples({ pro: null, public: bad })).toThrow(InvalidOrderMultipleError);
    }
    expect(() => orderMultiples({ pro: 1, public: null })).toThrow(/professionnels/u);
    expect(() => orderMultiples({ pro: null, public: 1 })).toThrow(/particuliers/u);
  });

  it("compare et reconnaît la paire vide", () => {
    expect(sameOrderMultiples({ pro: 12, public: null }, { pro: 12, public: null })).toBe(true);
    expect(sameOrderMultiples({ pro: 12, public: null }, NO_ORDER_MULTIPLES)).toBe(false);
    expect(isEmptyOrderMultiples(NO_ORDER_MULTIPLES)).toBe(true);
    expect(isEmptyOrderMultiples({ pro: null, public: 6 })).toBe(false);
  });
});

describe("ensureMinimumsOnMultiples — Q3 : le minimum est un multiple du multiple", () => {
  it("laisse passer un minimum multiple (24 pour 12), ou vide", () => {
    expect(() =>
      ensureMinimumsOnMultiples({ pro: 24, public: null }, { pro: 12, public: 12 }, "BRD-1"),
    ).not.toThrow();
    expect(() =>
      ensureMinimumsOnMultiples({ pro: null, public: null }, { pro: 12, public: 12 }, "BRD-1"),
    ).not.toThrow();
  });

  it("ne lie pas une audience sans multiple", () => {
    expect(() =>
      ensureMinimumsOnMultiples({ pro: 15, public: 7 }, { pro: null, public: null }, "BRD-1"),
    ).not.toThrow();
  });

  it("refuse 15 pour 12, en nommant l'article, la clientèle et la sortie", () => {
    const judged = () =>
      ensureMinimumsOnMultiples({ pro: null, public: 15 }, { pro: null, public: 12 }, "BRD-1");
    expect(judged).toThrow(MinQuantityOffOrderMultipleError);
    expect(judged).toThrow(/BRD-1.*par 12 \(particuliers\).*15/u);
  });
});
