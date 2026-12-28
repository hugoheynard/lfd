import type { SeatingPartition } from "@lfd/backoffice-contracts";

import {
  movedBy,
  newPartition,
  partitionAngle,
  partitionLength,
  partitionWarnings,
  resizedTo,
  stretched,
  turnedTo,
} from "../partitions";
import { newTable } from "../room-draft";

const ROOM = { widthCm: 1000, lengthCm: 800 };
const wall = (over: Partial<SeatingPartition> = {}): SeatingPartition => ({
  number: 1,
  startXCm: 300,
  startYCm: 400,
  endXCm: 700,
  endYCm: 400,
  ...over,
});
const OTHER = wall({ number: 2, startXCm: 500, startYCm: 0, endXCm: 500, endYCm: 250 });
const WITH_OTHER = { ...ROOM, partitions: [wall(), OTHER] };

describe("poser et déplacer une cloison", () => {
  it("neuve, elle suit le plus grand numéro et reste dans l'espace", () => {
    expect(newPartition({ xCm: 990, yCm: 300 }, WITH_OTHER)).toEqual(
      wall({ number: 3, startXCm: 800, startYCm: 300, endXCm: 1000, endYCm: 300 }),
    );
  });

  it("déplacée, elle garde sa longueur ; un bout s'aimante au mur", () => {
    expect(movedBy(wall(), { xCm: -294, yCm: 10 }, ROOM, 8)).toEqual(
      wall({ startXCm: 0, startYCm: 410, endXCm: 400, endYCm: 410 }),
    );
    expect(movedBy(wall(), { xCm: 9000, yCm: 0 }, ROOM, 0).endXCm).toBe(1000);
  });
});

describe("étirer une cloison par un bout", () => {
  it("sur le bout d'une autre, exactement", () => {
    expect(stretched(wall(), "start", { xCm: 504, yCm: 247 }, WITH_OTHER, 8)).toEqual(
      wall({ startXCm: 500, startYCm: 250 }),
    );
  });

  it("presque droite, elle se redresse ; aimant coupé, non", () => {
    expect(stretched(wall(), "end", { xCm: 811, yCm: 405 }, ROOM, 8)).toEqual(
      wall({ endXCm: 810 }),
    );
    expect(stretched(wall(), "end", { xCm: 811, yCm: 405 }, ROOM, 0).endYCm).toBe(405);
  });

  it("jamais réduite à rien", () => {
    expect(stretched(wall(), "end", { xCm: 310, yCm: 400 }, ROOM, 0)).toEqual(wall());
  });
});

describe("la régler au clavier", () => {
  it("un quart de tour autour de son milieu", () => {
    const turned = turnedTo(wall(), 90, ROOM);
    expect(turned).toEqual(wall({ startXCm: 500, startYCm: 200, endXCm: 500, endYCm: 600 }));
    expect(partitionAngle(turned)).toBe(90);
  });

  it("trop longue pour l'espace, elle s'arrête aux murs", () => {
    const longest = resizedTo(wall(), 5000, ROOM);
    expect(longest).toEqual(wall({ startXCm: 0, endXCm: 1000 }));
    expect(partitionLength(turnedTo(longest, 90, ROOM))).toBe(800);
  });
});

describe("ce qui la gêne se signale", () => {
  it("une table dessus, ou l'espace devenu trop petit", () => {
    const made = newTable("round", ROOM, []);
    const table = made === null ? [] : [{ ...made, xCm: 500, yCm: 430 }];
    const messages = (room: typeof ROOM) =>
      partitionWarnings(table, { ...room, partitions: [wall()] }).map(({ message }) => message);
    expect(messages(ROOM)).toEqual(["La cloison 1 touche la table 1, chaises comprises."]);
    expect(messages({ widthCm: 600, lengthCm: 800 })[0]).toBe("La cloison 1 dépasse de l’espace.");
  });
});
