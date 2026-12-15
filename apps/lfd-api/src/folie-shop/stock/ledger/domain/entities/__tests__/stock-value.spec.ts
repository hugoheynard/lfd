import { StockValueShortageError } from "../../errors/ledger-errors.js";
import { StockValue } from "../stock-value.js";

function received(quantity: number, value: bigint): StockValue {
  const stock = StockValue.empty("SKU-1");
  stock.receive(quantity, value);
  return stock;
}

describe("StockValue — le coût moyen tenu par la valeur", () => {
  it("une entrée ajoute la valeur de la ligne, pas un coût par pièce", () => {
    const stock = received(3, 1_000n);
    stock.receive(2, 1_001n);
    expect(stock.toPersistence()).toEqual({
      itemRef: "SKU-1",
      quantity: 5,
      valueMillicents: 2_001n,
      lastAverageMillicents: 400n,
    });
  });

  it("une sortie prend arrondi(valeur × n ÷ quantité), la dernière pièce emporte le reste", () => {
    const stock = received(3, 1_000n);
    expect(stock.issue(1)).toBe(333n);
    expect(stock.issue(1)).toBe(334n);
    expect(stock.issue(1)).toBe(333n);
    expect(stock.quantity).toBe(0);
    expect(stock.valueMillicents).toBe(0n);
  });

  it("la somme des sorties redonne exactement la valeur entrée, quel que soit le découpage", () => {
    const stock = received(7, 1_000_003n);
    const taken = [2, 1, 3, 1].map((n) => stock.issue(n));
    expect(taken.reduce((sum, value) => sum + value, 0n)).toBe(1_000_003n);
  });

  it("arrondit la moitié vers le haut", () => {
    expect(received(2, 3n).valueOf(1)).toBe(2n);
    expect(received(4, 2n).valueOf(1)).toBe(1n);
  });

  it("un déplacement lit la valeur sans rien sortir", () => {
    const stock = received(4, 1_000n);
    expect(stock.valueOf(1)).toBe(250n);
    expect(stock.quantity).toBe(4);
    expect(stock.valueOf(4)).toBe(1_000n);
  });

  it("refuse de sortir plus que la valeur ne compte", () => {
    expect(() => received(2, 10n).issue(3)).toThrow(StockValueShortageError);
    expect(() => StockValue.empty("X").valueOf(1)).toThrow(StockValueShortageError);
  });

  it("garde le dernier coût moyen connu quand la quantité retombe à zéro", () => {
    const stock = received(4, 1_000n);
    stock.issue(4);
    expect(stock.toPersistence().lastAverageMillicents).toBe(250n);
  });
});

describe("StockValue — l'entrée au coût moyen (inventaire positif)", () => {
  it("au coût moyen du moment", () => {
    const stock = received(3, 1_000n);
    expect(stock.receiveAtAverage(2)).toEqual({ value: 667n, unvalued: false });
    expect(stock.quantity).toBe(5);
  });

  it("au dernier coût moyen connu quand la quantité est nulle", () => {
    const stock = received(4, 1_000n);
    stock.issue(4);
    expect(stock.receiveAtAverage(3)).toEqual({ value: 750n, unvalued: false });
  });

  it("à zéro, et signalé, pour un article jamais valorisé", () => {
    const stock = StockValue.empty("X");
    expect(stock.receiveAtAverage(2)).toEqual({ value: 0n, unvalued: true });
  });
});

describe("StockValue — la revalorisation", () => {
  it("entre entière quand elle ne passe pas sous zéro", () => {
    const stock = received(2, 1_000n);
    expect(stock.revalue(-400n)).toEqual({ applied: -400n, overflow: 0n });
    expect(stock.valueMillicents).toBe(600n);
  });

  it("ne passe jamais sous zéro : le dépassement va en écart", () => {
    const stock = received(2, 1_000n);
    expect(stock.revalue(-1_500n)).toEqual({ applied: -1_000n, overflow: -500n });
    expect(stock.valueMillicents).toBe(0n);
  });

  it("sans pièce, rien n'entre", () => {
    expect(StockValue.empty("X").revalue(300n)).toEqual({ applied: 0n, overflow: 300n });
  });
});
