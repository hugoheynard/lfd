import type { SeatingDoor, SeatingTableLayout } from "@lfd/backoffice-contracts";

import { decorWarnings, setupWarnings } from "../layout-warnings";

const EXIT: SeatingDoor = {
  name: "",
  wall: "left",
  atCm: 400,
  widthCm: 140,
  flipped: false,
  emergency: true,
};
const ROOM = { widthCm: 1000, lengthCm: 800, doors: [], partitions: [], blocks: [] };
const WALL = { number: 1, startXCm: 600, startYCm: 0, endXCm: 600, endYCm: 800 };
/** Trop longue pour l'espace : le décor se gêne tout seul. */
const LONG_WALL = { number: 2, startXCm: 900, startYCm: 700, endXCm: 1100, endYCm: 700 };

function table(number: number, xCm: number, yCm = 400): SeatingTableLayout {
  return {
    number,
    shape: "round",
    xCm,
    yCm,
    widthCm: 150,
    lengthCm: 150,
    rotationDeg: 0,
    seats: 8,
    arrangement: "around",
    sections: [],
    closedSeats: [],
    modelId: null,
  };
}

const said = (warnings: ReturnType<typeof setupWarnings>) => warnings.map(({ message }) => message);

describe("ce qu'un décor change aux mises en place", () => {
  it("se dit pour chacune, sous son nom", () => {
    const setups = [
      { id: "a", name: "Dîner", tables: [table(1, 300)] },
      { id: "b", name: "Cabaret", tables: [table(4, 600), table(5, 990)] },
    ];
    expect(said(setupWarnings(ROOM, setups))).toEqual([
      "Cabaret : La table 5 dépasse de l’espace.",
    ]);
    expect(said(setupWarnings({ ...ROOM, partitions: [WALL] }, setups))).toEqual([
      "Cabaret : La table 5 dépasse de l’espace.",
      "Cabaret : La cloison 1 touche la table 4, chaises comprises.",
    ]);
  });

  it("ne répète pas ce que le décor se gêne tout seul", () => {
    const room = { ...ROOM, partitions: [LONG_WALL] };
    expect(said(decorWarnings(room, []))).toEqual(["La cloison 2 dépasse de l’espace."]);
    expect(setupWarnings(room, [{ id: "a", name: "Dîner", tables: [table(1, 300)] }])).toEqual([]);
  });

  it("une sortie bouchée reste grave, sans désigner une table du plan", () => {
    const setups = [{ id: "a", name: "Dîner", tables: [table(1, 100)] }];
    const [warning] = setupWarnings({ ...ROOM, doors: [EXIT] }, setups);
    expect(warning?.severe).toBe(true);
    expect(warning?.numbers.size).toBe(0);
  });
});
