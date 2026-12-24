import type { SeatingDoor } from "@lfd/backoffice-contracts";

import type { FloorTable } from "../geometry";
import { newBlock } from "../blocks";
import { newTable } from "../room-draft";
import {
  alignedIn,
  besideAll,
  type FloorSpace,
  frameOf,
  landingOf,
  madeFor,
  measuresIn,
  nearestSpace,
  passagesOf,
  spaceAt,
  spaceName,
  steppedTo,
  tablesIn,
} from "../spaces";

const space = (number: number, change: Partial<FloorSpace> = {}): FloorSpace => ({
  number,
  name: "",
  roomId: null,
  setupId: null,
  xCm: 0,
  yCm: 0,
  widthCm: 1_000,
  lengthCm: 800,
  doors: [],
  partitions: [],
  blocks: [],
  ...change,
});
const door = (wall: SeatingDoor["wall"], atCm: number): SeatingDoor => ({
  name: "",
  wall,
  atCm,
  widthCm: 90,
  flipped: false,
  emergency: false,
});
const table = (change: Partial<FloorTable> = {}): FloorTable => ({
  key: "a",
  number: 1,
  shape: "round",
  xCm: 500,
  yCm: 400,
  widthCm: 100,
  lengthCm: 100,
  rotationDeg: 0,
  seats: 4,
  arrangement: "around",
  sections: [],
  closedSeats: [],
  modelId: null,
  ...change,
});

const GROUND = space(1);
/** À droite du premier, 2 m plus bas, 6 m sur 4 m. */
const BESIDE = space(2, { xCm: 1_000, yCm: 200, widthCm: 600, lengthCm: 400 });
const BOTH = [GROUND, BESIDE];

describe("où est quoi", () => {
  it("un point est dans un espace, sur un mur commun dans le premier, ou nulle part", () => {
    expect(spaceAt(BOTH, { xCm: 1_200, yCm: 300 })?.number).toBe(2);
    expect(spaceAt(BOTH, { xCm: 1_000, yCm: 300 })?.number).toBe(1);
    expect(spaceAt(BOTH, { xCm: 1_200, yCm: 100 })).toBeNull();
    expect(nearestSpace(BOTH, { xCm: 1_500, yCm: 100 })?.number).toBe(2);
    expect(tablesIn(BESIDE, BOTH, [table(), table({ xCm: 1_300 })])).toHaveLength(1);
  });

  it("le cadre les entoure tous, à gauche de l'origine au besoin", () => {
    expect(frameOf([GROUND, space(3, { xCm: -500, yCm: -100, widthCm: 500 })])).toEqual({
      xCm: -500,
      yCm: -100,
      widthCm: 1_500,
      lengthCm: 900,
    });
    expect(spaceName(space(3))).toBe("Espace 3");
  });
});

describe("poser un espace", () => {
  const size = { widthCm: 600, lengthCm: 400 };

  it("ses murs s'aimantent à ceux des autres", () => {
    expect(landingOf(size, { xCm: 1_018, yCm: 13 }, [GROUND], 20)).toEqual({ xCm: 1_000, yCm: 0 });
    expect(landingOf(size, { xCm: 1_103, yCm: 53 }, [GROUND], 20)).toEqual({ xCm: 1_105, yCm: 55 });
  });

  it("lâché sur un autre, il se pose au plus près, à côté", () => {
    expect(landingOf(size, { xCm: 900, yCm: 100 }, [GROUND], 0)).toEqual({ xCm: 1_000, yCm: 100 });
    const landed = landingOf(size, { xCm: 900, yCm: 100 }, BOTH, 0);
    expect(BOTH.every((held) => landingOf(size, landed, [held], 0).xCm === landed.xCm)).toBe(true);
  });

  it("sans glisser, contre le plus à droite", () => {
    expect(besideAll(BOTH)).toEqual({ xCm: 1_600, yCm: 200 });
  });
});

describe("passer d'un espace à l'autre", () => {
  it("le mur commun s'ouvre, là où ils se touchent", () => {
    expect(passagesOf(BOTH)).toEqual([
      { from: { xCm: 1_000, yCm: 200 }, to: { xCm: 1_000, yCm: 600 } },
    ]);
    expect(passagesOf([GROUND, space(2, { yCm: 800, xCm: 600 })])).toEqual([
      { from: { xCm: 600, yCm: 800 }, to: { xCm: 1_000, yCm: 800 } },
    ]);
  });

  it("une porte dans ce mur garde le mur ; ailleurs, elle n'y change rien", () => {
    expect(passagesOf([{ ...GROUND, doors: [door("right", 400)] }, BESIDE])).toEqual([]);
    expect(passagesOf([GROUND, { ...BESIDE, doors: [door("left", 100)] }])).toEqual([]);
    expect(passagesOf([{ ...GROUND, doors: [door("right", 100)] }, BESIDE])).toHaveLength(1);
  });

  it("une porte à cheval sur le bout du mur commun le garde fermé", () => {
    expect(passagesOf([{ ...GROUND, doors: [door("right", 180)] }, BESIDE])).toEqual([]);
  });

  it("ce qui est contre le mur le garde fermé derrière lui", () => {
    const lift = newBlock("closed", { xCm: 100, yCm: 50 }, BESIDE, []);
    const against = { ...lift, xCm: 100, yCm: 50, widthCm: 200, lengthCm: 100, rotationDeg: 0 };
    expect(passagesOf([GROUND, { ...BESIDE, blocks: [against] }])).toEqual([
      { from: { xCm: 1_000, yCm: 300 }, to: { xCm: 1_000, yCm: 600 } },
    ]);
    const away = { ...against, xCm: 300 };
    expect(passagesOf([GROUND, { ...BESIDE, blocks: [away] }])).toEqual(passagesOf(BOTH));
  });

  it("écartés, ou se touchant à peine : pas de passage", () => {
    expect(passagesOf([GROUND, { ...BESIDE, xCm: 1_005 }])).toEqual([]);
    expect(passagesOf([GROUND, { ...BESIDE, yCm: 750 }])).toEqual([]);
  });
});

describe("une table dans un plan à plusieurs espaces", () => {
  it("s'aligne et se mesure dans le repère de son espace", () => {
    const { point } = alignedIn(BESIDE, table(), { xCm: 1_304, yCm: 396 }, [], 10);
    expect(point).toEqual({ xCm: 1_300, yCm: 400 });
    expect(measuresIn(BESIDE, table({ ...point }), []).map(({ cm }) => cm)).toEqual([
      250, 250, 150, 150,
    ]);
  });

  it("au clavier, s'arrête au mur, et entre dans l'espace qui le touche", () => {
    const from = { xCm: 950, yCm: 400 };
    expect(steppedTo(BOTH, table(), from, { xCm: 960, yCm: 400 })).toEqual({
      xCm: 1_050,
      yCm: 400,
    });
    expect(steppedTo([GROUND], table(), from, { xCm: 960, yCm: 400 })).toEqual(from);
    const back = { xCm: 1_050, yCm: 400 };
    expect(steppedTo(BOTH, table(), back, { xCm: 1_040, yCm: 400 })).toEqual(from);
  });

  it("neuve, elle va dans le premier espace où elle tient", () => {
    const tiny = space(1, { widthCm: 260, lengthCm: 260 });
    const make = (held: readonly FloorTable[]) =>
      madeFor([tiny, BESIDE], held, (room, tables) => newTable("round", room, tables));
    expect(make([])).toMatchObject({ number: 1, xCm: 123, yCm: 123 });
    const second = make([table({ xCm: 130, yCm: 130, widthCm: 150, lengthCm: 150 })]);
    expect(second?.number).toBe(2);
    expect(second?.xCm).toBeGreaterThan(1_000);
  });
});
