import type { SeatingDoor } from "@lfd/backoffice-contracts";

import { doorMeasures, doorPose, doorWarnings, freeDoor, nearestWall, onWall } from "../doors";
import { newTable } from "../room-draft";

const ROOM = { widthCm: 1000, lengthCm: 800 };
const door = (over: Partial<SeatingDoor> = {}): SeatingDoor => ({
  name: "",
  wall: "top",
  atCm: 500,
  widthCm: 90,
  ...over,
});
const table = (xCm: number, yCm: number) => {
  const made = newTable("round", ROOM, []);
  if (made === null) {
    throw new RangeError("aucune table");
  }
  return { ...made, xCm, yCm };
};
const messages = (doors: readonly SeatingDoor[], ...tables: ReturnType<typeof table>[]) =>
  doorWarnings(doors, tables, ROOM).map(({ message }) => message);

describe("une porte se colle au mur", () => {
  it("au plus proche du pointeur, même au-delà du dessin", () => {
    expect(nearestWall({ xCm: 500, yCm: 60 }, 90, ROOM)).toEqual({ wall: "top", atCm: 500 });
    expect(nearestWall({ xCm: 990, yCm: 402 }, 90, ROOM)).toEqual({ wall: "right", atCm: 400 });
    expect(nearestWall({ xCm: 300, yCm: 900 }, 90, ROOM)).toEqual({ wall: "bottom", atCm: 300 });
    expect(nearestWall({ xCm: -40, yCm: 400 }, 90, ROOM)).toEqual({ wall: "left", atCm: 400 });
  });

  it("se centre dans son mur quand elle passe près du milieu", () => {
    expect(nearestWall({ xCm: 509, yCm: 0 }, 90, ROOM, 10).atCm).toBe(500);
    expect(nearestWall({ xCm: 512, yCm: 0 }, 90, ROOM, 10).atCm).toBe(510);
  });

  it("se mesure de ses bords aux coins du mur", () => {
    expect(doorMeasures(door({ atCm: 200 }), ROOM).map(({ cm }) => cm)).toEqual([155, 755]);
    expect(doorMeasures(door({ wall: "left", atCm: 45 }), ROOM).map(({ cm }) => cm)).toEqual([710]);
  });

  it("sans dépasser du coin", () => {
    expect(onWall("top", 0, 90, ROOM).atCm).toBe(45);
    expect(onWall("left", 5000, 90, ROOM).atCm).toBe(755);
    expect(onWall("left", 10, 900, ROOM).atCm).toBe(400);
  });

  it("s'ouvre toujours vers l'intérieur", () => {
    expect(doorPose({ wall: "right", atCm: 200 }, ROOM)).toEqual({
      xCm: 1000,
      yCm: 200,
      rotationDeg: 90,
    });
  });

  it("ajoutée d'un clic, va sur un mur libre", () => {
    const first = freeDoor(ROOM, []);
    expect(first).toMatchObject({ wall: "bottom", atCm: 500 });
    expect(freeDoor(ROOM, [first]).wall).toBe("top");
  });
});

describe("ce qui gêne une porte se signale", () => {
  it("une table devant, sur chaque mur ; plus loin, non", () => {
    expect(messages([door()], table(500, 120))).toEqual(["Porte 1 est gênée par la table 1."]);
    expect(messages([door({ wall: "right", atCm: 400 })], table(880, 400))).toHaveLength(1);
    expect(messages([door({ wall: "left", atCm: 400 })], table(120, 400))).toHaveLength(1);
    expect(messages([door({ wall: "bottom" })], table(500, 680))).toHaveLength(1);
    expect(messages([door()], table(500, 400))).toEqual([]);
  });

  it("deux portes au même endroit, ou une porte plus large que ce qui reste de mur", () => {
    expect(messages([door({ name: "Entrée" }), door({ atCm: 560 })])).toEqual([
      "Entrée et Porte 2 se chevauchent.",
    ]);
    expect(messages([door({ atCm: 20 })])).toEqual([
      "Porte 1 dépasse de son mur : déplacez-la ou réduisez-la.",
    ]);
  });
});
