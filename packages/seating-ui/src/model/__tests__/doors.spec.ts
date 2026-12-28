import type { SeatingDoor } from "@lfd/backoffice-contracts";

import {
  doorMeasures,
  doorPose,
  doorWarnings,
  fittedDoors,
  freeDoor,
  nearestWall,
  onWall,
} from "../doors";
import { newTable } from "../room-draft";

const ROOM = { widthCm: 1000, lengthCm: 800 };
const door = (over: Partial<SeatingDoor> = {}): SeatingDoor => ({
  name: "",
  wall: "top",
  atCm: 500,
  widthCm: 90,
  flipped: false,
  emergency: false,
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
    expect(nearestWall({ xCm: 500, yCm: 60 }, 90, ROOM)).toEqual({
      wall: "top",
      atCm: 500,
      flipped: false,
    });
    expect(nearestWall({ xCm: 990, yCm: 402 }, 90, ROOM)).toEqual({
      wall: "right",
      atCm: 400,
      flipped: false,
    });
    expect(nearestWall({ xCm: 300, yCm: 900 }, 90, ROOM)).toEqual({
      wall: "bottom",
      atCm: 300,
      flipped: false,
    });
    expect(nearestWall({ xCm: -40, yCm: 400 }, 90, ROOM)).toEqual({
      wall: "left",
      atCm: 400,
      flipped: false,
    });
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
    expect(doorPose({ wall: "right", atCm: 200, flipped: false }, ROOM)).toEqual({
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

describe("une porte sur une cloison", () => {
  const WALLED = {
    ...ROOM,
    partitions: [{ number: 4, startXCm: 500, startYCm: 200, endXCm: 500, endYCm: 600 }],
  };

  it("se pose du côté où l'on est", () => {
    expect(nearestWall({ xCm: 520, yCm: 300 }, 90, WALLED)).toEqual({
      wall: 4,
      atCm: 100,
      flipped: true,
    });
    expect(nearestWall({ xCm: 480, yCm: 300 }, 90, WALLED).flipped).toBe(false);
  });

  it("une cloison plus étroite que la porte n'en reçoit pas", () => {
    expect(nearestWall({ xCm: 505, yCm: 300 }, 500, WALLED).wall).toBe("top");
  });

  it("la suit quand elle raccourcit, et disparaît avec elle", () => {
    const held = [door({ wall: 4, atCm: 350 }), door()];
    const [partition] = WALLED.partitions;
    const shorter = { ...ROOM, partitions: [{ ...partition, endYCm: 400 }] } as typeof WALLED;
    expect(fittedDoors(held, shorter)[0]?.atCm).toBe(155);
    expect(fittedDoors(held, ROOM)).toEqual([door()]);
  });

  it("une table derrière elle ne la gêne que du côté où elle s'ouvre", () => {
    const at = (flipped: boolean) =>
      doorWarnings([door({ wall: 4, atCm: 200, flipped })], [table(640, 400)], WALLED);
    expect(at(true)).toHaveLength(1);
    expect(at(false)).toHaveLength(0);
  });

  it("s'ouvrir sur une autre cloison se signale", () => {
    const crossing = { number: 5, startXCm: 450, startYCm: 50, endXCm: 550, endYCm: 50 };
    const [warning] = doorWarnings([door()], [], { ...ROOM, partitions: [crossing] });
    expect(warning?.message).toBe("Porte 1 est gênée par la cloison 5.");
  });
});

/**
 * Régression : deux cloisons de part et d'autre d'une porte, un couloir, se signalaient
 * comme si elles la bouchaient.
 */
describe("un couloir derrière une porte", () => {
  const side = (number: number, xCm: number) => ({
    ...{ number, startXCm: xCm, startYCm: 0 },
    ...{ endXCm: xCm, endYCm: 300 },
  });

  it("ses cloisons la bordent, elles ne la gênent pas ; au milieu, si", () => {
    const hall = { ...ROOM, partitions: [side(1, 455), side(2, 550)] };
    expect(doorWarnings([door()], [], hall)).toEqual([]);
    expect(doorWarnings([door()], [], { ...ROOM, partitions: [side(1, 500)] })).toHaveLength(1);
  });
});

describe("une sortie de secours", () => {
  const exit = door({ emergency: true });
  const block = (kind: "furniture" | "zone") => ({
    ...{ number: 1, kind, name: "", xCm: 500, yCm: 120, widthCm: 100, lengthCm: 40 },
    ...{ rotationDeg: 0, leftArm: null, rightArm: null, outline: [] },
    texture: "plain" as const,
  });

  it("bouchée, elle passe avant tout ; son passage va plus loin que son battant", () => {
    const [warning] = doorWarnings([exit], [table(500, 260)], ROOM);
    expect(warning).toMatchObject({ severe: true });
    expect(warning?.message).toBe(
      "Sortie de secours 1 doit rester libre. Devant elle : la table 1.",
    );
    expect(doorWarnings([door()], [table(500, 260)], ROOM)).toEqual([]);
  });

  it("un meuble la gêne ; une zone à garder libre la protège", () => {
    const seen = (kind: "furniture" | "zone") =>
      doorWarnings([exit], [], { ...ROOM, blocks: [block(kind)] }).length;
    expect([seen("furniture"), seen("zone")]).toEqual([1, 0]);
  });
});
