import { alignedAt, measureLabel, measuresAround } from "../alignment";
import type { FloorTable } from "../geometry";

const ROOM = { widthCm: 1000, lengthCm: 800 };
const table = (key: string, xCm: number, yCm: number, over: Partial<FloorTable> = {}) =>
  ({
    key,
    number: 1,
    shape: "rectangle",
    xCm,
    yCm,
    widthCm: 100,
    lengthCm: 80,
    rotationDeg: 0,
    seats: 4,
    arrangement: "around",
    sections: [],
    closedSeats: [],
    modelId: null,
    ...over,
  }) satisfies FloorTable;
const OTHER = table("b", 300, 200);
const at = (xCm: number, yCm: number, reach = 8, moved = table("a", 0, 0)) =>
  alignedAt(moved, { xCm, yCm }, [OTHER], ROOM, reach);

describe("une table s'aligne sur ce qui l'entoure", () => {
  it("milieu sur milieu, avec le trait qui relie les deux", () => {
    const { point, guides } = at(305, 600);
    expect(point).toEqual({ xCm: 300, yCm: 600 });
    expect(guides).toContainEqual({ from: { xCm: 300, yCm: 160 }, to: { xCm: 300, yCm: 640 } });
  });

  it("bord sur bord, même de tailles différentes", () => {
    const wide = table("a", 0, 0, { widthCm: 200 });
    expect(at(353, 600, 8, wide).point.xCm).toBe(350);
  });

  it("bord contre bord", () => {
    expect(at(404, 600).point.xCm).toBe(400);
  });

  it("chaque axe pour lui-même, et sur le milieu de l'espace", () => {
    expect(at(497, 203).point).toEqual({ xCm: 500, yCm: 200 });
  });

  it("hors de portée ou aimant coupé, elle reste où on la met, sans trait", () => {
    expect(at(320, 610)).toEqual({ point: { xCm: 320, yCm: 610 }, guides: [] });
    expect(at(305, 600, 0)).toEqual({ point: { xCm: 305, yCm: 600 }, guides: [] });
  });

  it("jamais dans le mur", () => {
    expect(at(-50, 600).point.xCm).toBe(50);
  });
});

describe("les cotes, de bord à bord", () => {
  const cms = (moved: FloorTable, others: readonly FloorTable[] = [OTHER]) =>
    measuresAround(moved, others, ROOM).map(({ cm }) => cm);

  it("jusqu'aux murs, ou à la table qu'on rencontre avant", () => {
    expect(cms(table("a", 600, 200))).toEqual([200, 350, 160, 560]);
    expect(cms(table("a", 600, 600))).toEqual([550, 350, 560, 160]);
  });

  it("la plus proche des deux", () => {
    expect(cms(table("a", 700, 200), [OTHER, table("c", 500, 210)])[0]).toBe(100);
  });

  it("contre un mur, pas de cote nulle", () => {
    expect(cms(table("a", 50, 600))).toEqual([900, 560, 160]);
  });

  it("s'écrivent en mètres", () => {
    expect(measureLabel(125)).toBe("1,25 m");
  });
});
