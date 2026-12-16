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

describe("StockValue — les frontières de la valeur", () => {
  it("une sortie refusée ne touche ni la quantité ni la valeur", () => {
    const stock = received(2, 10n);
    expect(() => stock.issue(3)).toThrow(StockValueShortageError);
    expect(stock.toPersistence()).toMatchObject({ quantity: 2, valueMillicents: 10n });
  });

  it("la dernière pièce emporte le reste même quand le calcul arrondirait autrement", () => {
    // 3 pièces pour 1 millicentime : chaque pièce vaudrait 0,33 arrondi à 0.
    const stock = received(3, 1n);
    expect([stock.issue(1), stock.issue(1), stock.issue(1)]).toEqual([0n, 1n, 0n]);
    expect(stock.valueMillicents).toBe(0n);
  });

  it("tient des valeurs au-delà de 2^53 sans perdre un millicentime", () => {
    const total = 10n ** 20n + 7n;
    const stock = received(3, total);
    const taken = [stock.issue(1), stock.issue(1), stock.issue(1)];
    expect(taken.reduce((sum, value) => sum + value, 0n)).toBe(total);
  });

  it("une entrée à zéro est admise, et le coût moyen retombe à zéro", () => {
    const stock = received(2, 0n);
    expect(stock.toPersistence().lastAverageMillicents).toBe(0n);
    expect(stock.issue(1)).toBe(0n);
  });

  it("se reconstitue à l'identique depuis son instantané, sans partager l'état", () => {
    const stock = received(4, 1_000n);
    const copy = StockValue.rehydrate(stock.toPersistence());
    copy.issue(2);
    expect(stock.toPersistence()).toMatchObject({ quantity: 4, valueMillicents: 1_000n });
    expect(copy.toPersistence()).toMatchObject({ quantity: 2, valueMillicents: 500n });
  });

  it("un article jamais valorisé n'a pas de dernier coût moyen (null), ce qui n'est pas un coût de zéro", () => {
    expect(StockValue.empty("X").toPersistence().lastAverageMillicents).toBeNull();
  });
});

describe("StockValue — l'entrée au coût moyen, frontières", () => {
  it("n'est pas « jamais valorisé » quand l'article a déjà eu un coût, même à quantité nulle", () => {
    const stock = received(2, 600n);
    stock.issue(2);
    expect(stock.receiveAtAverage(5)).toEqual({ value: 1_500n, unvalued: false });
  });

  it("un article à zéro valeur mais des pièces entre à zéro sans être dit « jamais valorisé »", () => {
    const stock = received(2, 0n);
    expect(stock.receiveAtAverage(3)).toEqual({ value: 0n, unvalued: false });
  });

  it("arrondit l'entrée au coût moyen avec la même règle que la sortie", () => {
    const stock = received(3, 1_000n);
    expect(stock.receiveAtAverage(1).value).toBe(333n);
  });
});

describe("StockValue — la revalorisation, frontières", () => {
  it("une baisse égale à la valeur ramène exactement à zéro, sans dépassement", () => {
    const stock = received(2, 500n);
    expect(stock.revalue(-500n)).toEqual({ applied: -500n, overflow: 0n });
    expect(stock.valueMillicents).toBe(0n);
  });

  it("une baisse d'un millicentime de plus que la valeur : tout est appliqué, un va en écart", () => {
    const stock = received(2, 500n);
    expect(stock.revalue(-501n)).toEqual({ applied: -500n, overflow: -1n });
    expect(stock.valueMillicents).toBe(0n);
  });

  it("une baisse sur une valeur déjà nulle n'applique rien et tout va en écart", () => {
    const stock = received(2, 0n);
    expect(stock.revalue(-40n)).toEqual({ applied: 0n, overflow: -40n });
    expect(stock.valueMillicents).toBe(0n);
  });

  it("sans pièce, une baisse comme une hausse vont entières en écart", () => {
    const stock = received(1, 100n);
    stock.issue(1);
    expect(stock.revalue(50n)).toEqual({ applied: 0n, overflow: 50n });
    expect(stock.revalue(-50n)).toEqual({ applied: 0n, overflow: -50n });
    expect(stock.valueMillicents).toBe(0n);
  });

  it("un montant nul ne change rien", () => {
    const stock = received(2, 500n);
    expect(stock.revalue(0n)).toEqual({ applied: 0n, overflow: 0n });
    expect(stock.valueMillicents).toBe(500n);
  });

  it("une hausse entre entière et déplace le coût moyen ; la dernière pièce emporte le tout", () => {
    const stock = received(2, 500n);
    stock.revalue(100n);
    expect(stock.toPersistence().lastAverageMillicents).toBe(300n);
    stock.issue(1);
    expect(stock.issue(1)).toBe(300n);
    expect(stock.valueMillicents).toBe(0n);
  });

  it("applied + overflow redonne toujours le montant demandé", () => {
    for (const amount of [-1_000n, -500n, -1n, 0n, 1n, 999n]) {
      const stock = received(2, 500n);
      const { applied, overflow } = stock.revalue(amount);
      expect(applied + overflow).toBe(amount);
      expect(stock.valueMillicents).toBeGreaterThanOrEqual(0n);
    }
  });
});

describe("StockValue — la part d'un coût tardif qui revient au stock (§ 4.5)", () => {
  it("tout revient au stock quand les pièces peuvent toutes y être", () => {
    const stock = received(12, 12_000n);
    expect(stock.revalueEntered(1_001n, 10)).toEqual({ applied: 1_001n, overflow: 0n });
    expect(stock.valueMillicents).toBe(13_001n);
    expect(stock.quantity).toBe(12);
  });

  it("garde la fraction encore en stock, arrondie une fois, et le reste en écart", () => {
    const stock = received(10, 10_000n);
    stock.issue(7);
    // 1 001 × 3 ÷ 10 = 300,3.
    expect(stock.revalueEntered(1_001n, 10)).toEqual({ applied: 300n, overflow: 701n });
    expect(stock.valueMillicents).toBe(3_300n);
  });

  it("une baisse s'arrondit comme la hausse égale", () => {
    const half = () => received(1, 10_000n);
    expect(half().revalueEntered(5n, 2)).toEqual({ applied: 3n, overflow: 2n });
    expect(half().revalueEntered(-5n, 2)).toEqual({ applied: -3n, overflow: -2n });
  });

  it("tout va en écart quand il ne reste aucune pièce", () => {
    const stock = received(4, 1_000n);
    stock.issue(4);
    expect(stock.revalueEntered(900n, 4)).toEqual({ applied: 0n, overflow: 900n });
    expect(stock.toPersistence()).toMatchObject({
      valueMillicents: 0n,
      lastAverageMillicents: 250n,
    });
  });

  it("une baisse ne passe jamais la valeur sous zéro", () => {
    const stock = received(2, 100n);
    expect(stock.revalueEntered(-250n, 2)).toEqual({ applied: -100n, overflow: -150n });
    expect(stock.valueMillicents).toBe(0n);
  });
});
