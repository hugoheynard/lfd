import { seasonNeed } from "../season-need.js";
import { splitBySize } from "../size-split.js";

const tee = (sku: string, sizeCode: string | null) => ({ sku, sizeCode });
const curve = (parts: Readonly<Record<string, number>>) =>
  Object.entries(parts).map(([sizeCode, weight]) => ({ sizeCode, weight }));
const total = (pieces: ReadonlyMap<string, number> | null) =>
  [...(pieces ?? new Map<string, number>()).values()].reduce((sum, value) => sum + value, 0);

const SIZES = [tee("S", "S"), tee("M", "M"), tee("L", "L")];

describe("La répartition entre les tailles", () => {
  it("suit la courbe, au plus fort reste", () => {
    const { pieces } = splitBySize(10, SIZES, curve({ S: 1, M: 2, L: 1 }));
    expect([...(pieces ?? [])]).toEqual([
      ["S", 3],
      ["M", 5],
      ["L", 2],
    ]);
  });

  it("redonne toujours la quantité visée, quelle que soit la courbe", () => {
    const colours = SIZES.flatMap(({ sku, sizeCode }) => [
      ...[tee(`${sku}-V`, sizeCode), tee(`${sku}-B`, sizeCode), tee(`${sku}-N`, sizeCode)],
    ]);
    for (let target = 1; target < 200; target += 1) {
      const { pieces } = splitBySize(target, colours, curve({ S: 3, M: 7, L: 5 }));
      expect(total(pieces)).toBe(target);
    }
  });

  it("partage une taille entre ses couleurs à égalité", () => {
    const { pieces } = splitBySize(5, [tee("M-V", "M"), tee("M-B", "M")], curve({ M: 1 }));
    expect([...(pieces ?? []).values()]).toEqual([3, 2]);
  });

  it("une taille hors de la courbe ne reçoit rien, et c'est dit", () => {
    const { pieces, sizesWithoutWeight } = splitBySize(9, SIZES, curve({ S: 1, M: 2 }));
    expect([pieces?.get("L"), sizesWithoutWeight, total(pieces)]).toEqual([0, ["L"], 9]);
  });

  it("sans courbe, ou sans aucune de ses tailles, ne devine pas", () => {
    expect(splitBySize(9, SIZES, null).pieces).toBeNull();
    expect(splitBySize(9, SIZES, curve({ "3 mois": 1 })).pieces).toBeNull();
    expect(splitBySize(9, [], curve({ S: 1 })).pieces).toBeNull();
  });

  it("un produit sans taille se répartit sans courbe", () => {
    expect([...(splitBySize(7, [tee("MUG", null)], null).pieces ?? [])]).toEqual([["MUG", 7]]);
  });

  it("le besoin n'est jamais négatif", () => {
    const held = { available: 20, incoming: 30, sold: 10 };
    expect(seasonNeed({ planned: 100, ...held })).toBe(40);
    expect(seasonNeed({ planned: 59, ...held })).toBe(0);
  });
});
