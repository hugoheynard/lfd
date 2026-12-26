import { blockBounds } from "../block-outline";
import { blockWarnings, newBlock, newRound, ROUND_BLOCKS, rounded, sized } from "../blocks";
import { movedNode, sampled } from "../free-outline";
import { newTable } from "../room-draft";
import { roundNodes, roundShapeOf } from "../round-shapes";

const ROOM = { widthCm: 1000, lengthCm: 800 };
const CENTRE = { xCm: 500, yCm: 400 };

describe("les formes rondes", () => {
  it("un rond est un cercle, à un centimètre près", () => {
    const radii = sampled(roundNodes("round", { widthCm: 400, lengthCm: 400 })).map(
      ({ xCm, yCm }) => Math.hypot(xCm, yCm),
    );
    expect(Math.min(...radii)).toBeGreaterThan(199);
    expect(Math.max(...radii)).toBeLessThan(201);
  });

  it("un demi-rond a son côté plat en bas, et la profondeur demandée", () => {
    const points = sampled(roundNodes("half", { widthCm: 400, lengthCm: 200 }));
    const fromFlatSide = points.map(({ xCm, yCm }) => Math.hypot(xCm, yCm - 100));
    expect(Math.min(...fromFlatSide)).toBeGreaterThan(199);
    expect(Math.max(...fromFlatSide)).toBeLessThan(201);
  });

  it.each(["round", "half"] as const)("étiré puis ramené, « %s » le reste", (shape) => {
    const start = rounded(newBlock("bar", CENTRE, ROOM, []), shape);
    const small = sized(start, 33, 41);
    expect(roundShapeOf(small.outline, small)).toBe(shape);
    expect(sized(small, start.widthCm, start.lengthCm)).toEqual(start);
  });

  it("un point repris à la main n'est plus un rond", () => {
    const size = { widthCm: 400, lengthCm: 400 };
    const pulled = movedNode(roundNodes("round", size), 0, { xCm: 60, yCm: -200 }, 0);
    expect(roundShapeOf(pulled, size)).toBeNull();
  });

  it("neuf près d'un mur, il reste dans l'espace, réduit s'il est trop grand", () => {
    const corner = newRound(ROUND_BLOCKS.roundzone, { xCm: 5, yCm: 5 }, ROOM, []);
    expect(corner).toMatchObject({ kind: "zone", texture: "hatching", xCm: 200, yCm: 200 });
    const tight = newRound(ROUND_BLOCKS.roundzone, CENTRE, { widthCm: 300, lengthCm: 200 }, []);
    expect(blockBounds(tight)).toMatchObject({ widthCm: 300, lengthCm: 200 });
  });

  it("une scène posée porte son nom", () => {
    expect(newRound(ROUND_BLOCKS.halfstage, CENTRE, ROOM, []).name).toBe("Scène");
  });

  it("une table dans le coin du carré, hors du rond, ne se signale pas", () => {
    const zone = newRound(ROUND_BLOCKS.roundzone, CENTRE, ROOM, []);
    const at = (xCm: number, yCm: number) => {
      const made = newTable("round", ROOM, []);
      const small = made === null ? [] : [{ ...made, xCm, yCm, widthCm: 40, lengthCm: 40 }];
      return blockWarnings([zone], small, ROOM);
    };
    expect(at(500, 400)).toHaveLength(1);
    expect(at(290, 190)).toHaveLength(0);
  });
});
