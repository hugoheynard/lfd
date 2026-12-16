import type { PackOffer } from "../../ports/sourcing.reader.js";
import { roundToPacks } from "../pack-rounding.js";

const pack = (reference: string, contents: Readonly<Record<string, number>>): PackOffer => ({
  ...{ packId: `pk-${reference}`, supplierId: "sup-1", reference },
  lines: Object.entries(contents).map(([sku, pieces]) => ({ sku, pieces })),
});
const round = (needs: Readonly<Record<string, number>>, ...offers: readonly PackOffer[]) => {
  const { packs, loose, ordered } = roundToPacks(new Map(Object.entries(needs)), offers);
  return {
    packs: Object.fromEntries(packs.map(({ pack: one, packCount }) => [one.reference, packCount])),
    loose: Object.fromEntries(loose.map(({ sku, pieces }) => [sku, pieces])),
    ordered: Object.fromEntries(ordered),
  };
};

describe("Ramener un besoin aux cartons du fournisseur", () => {
  it("sans carton, à la pièce", () => {
    expect(round({ MUG: 7 })).toEqual({ packs: {}, loose: { MUG: 7 }, ordered: { MUG: 7 } });
  });

  it("au carton du dessus, jamais en dessous du besoin", () => {
    expect(round({ MUG: 25 }, pack("M12", { MUG: 12 }))).toEqual({
      ...{ packs: { M12: 3 }, loose: {}, ordered: { MUG: 36 } },
    });
    expect(round({ MUG: 24 }, pack("M12", { MUG: 12 })).ordered).toEqual({ MUG: 24 });
  });

  it("entre deux cartons unis, celui qui dépasse le moins, puis le moins de cartons", () => {
    const offers = [pack("M12", { MUG: 12 }), pack("M10", { MUG: 10 }), pack("M5", { MUG: 5 })];
    expect(round({ MUG: 12 }, ...offers).packs).toEqual({ M12: 1 });
    expect(round({ MUG: 20 }, ...offers).packs).toEqual({ M10: 2 });
  });

  it("l'assortiment d'abord tant que tout le monde en a besoin, puis le carton uni", () => {
    const offers = [
      pack("ASSORT", { S: 1, M: 2, L: 1 }),
      pack("M6", { M: 6 }),
      pack("S6", { S: 6 }),
    ];
    expect(round({ S: 5, M: 10, L: 3 }, ...offers)).toEqual({
      packs: { ASSORT: 3, M6: 1, S6: 1 },
      loose: {},
      ordered: { S: 9, M: 12, L: 3 },
    });
  });

  it("un assortiment seul couvre la taille la plus demandée, et dit ce que les autres gagnent", () => {
    expect(round({ S: 1, M: 9 }, pack("ASSORT", { S: 1, M: 2, L: 1 }))).toEqual({
      ...{ packs: { ASSORT: 5 }, loose: {}, ordered: { S: 5, M: 10, L: 5 } },
    });
  });

  it("couvre toujours le besoin, dans tous les mélanges", () => {
    const offers = [
      pack("A", { S: 1, M: 2, L: 2 }),
      pack("B", { S: 3, L: 1 }),
      pack("C", { M: 7 }),
    ];
    for (let seed = 1; seed < 300; seed += 1) {
      const needs = { S: seed % 13, M: seed % 29, L: seed % 7, MUG: seed % 5 };
      const asked = Object.fromEntries(Object.entries(needs).filter(([, pieces]) => pieces > 0));
      const { ordered } = round(asked, ...offers);
      expect(Object.entries(asked).every(([sku, need]) => (ordered[sku] ?? 0) >= need)).toBe(true);
    }
  });

  it("la même demande donne la même commande, quel que soit l'ordre lu", () => {
    const offers = [pack("B", { MUG: 6 }), pack("A", { MUG: 6 })];
    expect(round({ MUG: 6 }, ...offers)).toEqual(round({ MUG: 6 }, ...offers.reverse()));
    expect(round({ MUG: 6 }, ...offers).packs).toEqual({ A: 1 });
  });

  it("rien à commander ne commande rien", () => {
    expect(round({}, pack("M12", { MUG: 12 }))).toEqual({ packs: {}, loose: {}, ordered: {} });
  });
});
