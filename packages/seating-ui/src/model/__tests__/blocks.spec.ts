import type { SeatingBlock } from "@lfd/backoffice-contracts";

import { blockWarnings, movedBlock, newBlock, resizedBlock, turnedBlock } from "../blocks";
import { newTable } from "../room-draft";

const ROOM = { widthCm: 1000, lengthCm: 800 };
const bar = (over: Partial<SeatingBlock> = {}): SeatingBlock => ({
  number: 1,
  kind: "bar",
  name: "",
  xCm: 500,
  yCm: 400,
  widthCm: 300,
  lengthCm: 70,
  rotationDeg: 0,
  ...over,
});

describe("poser un bar, un meuble ou une zone", () => {
  it("neuf, il prend le numéro suivant et reste entre les murs", () => {
    expect(newBlock("furniture", { xCm: 5, yCm: 5 }, ROOM, [bar({ number: 6 })])).toEqual(
      bar({ number: 7, kind: "furniture", xCm: 60, yCm: 30, widthCm: 120, lengthCm: 60 }),
    );
  });

  it("glissé près d'un mur, il s'y colle", () => {
    const { block } = movedBlock(bar(), { xCm: 500, yCm: 41 }, [], ROOM, 8);
    expect(block.yCm).toBe(35);
  });
});

describe("tirer un coin", () => {
  it("le coin d'en face ne bouge pas", () => {
    const pulled = resizedBlock(bar(), { x: 1, y: 1 }, { xCm: 752, yCm: 499 }, ROOM, true);
    expect(pulled).toMatchObject({ widthCm: 400, lengthCm: 135 });
    expect(pulled.xCm - pulled.widthCm / 2).toBe(350);
  });

  it("tourné d'un quart aussi : la largeur se lit de haut en bas", () => {
    const turned = bar({ rotationDeg: 90 });
    const pulled = resizedBlock(turned, { x: 1, y: 1 }, { xCm: 465, yCm: 650 }, ROOM, true);
    expect(pulled).toMatchObject({ widthCm: 400, lengthCm: 70, xCm: 500, yCm: 450 });
  });

  it("jamais réduit à rien, ni tiré au-delà des murs", () => {
    expect(resizedBlock(bar(), { x: 1, y: 1 }, { xCm: 0, yCm: 0 }, ROOM, true)).toMatchObject({
      widthCm: 10,
      lengthCm: 10,
    });
    const wide = resizedBlock(bar(), { x: 1, y: 1 }, { xCm: 5000, yCm: 435 }, ROOM, true);
    expect(wide.widthCm).toBe(650);
  });
});

describe("tourner", () => {
  it("vers le pointeur, calé tous les quinze degrés ; aimant coupé, au degré près", () => {
    expect(turnedBlock(bar(), { xCm: 500, yCm: 0 }, true).rotationDeg).toBe(0);
    expect(turnedBlock(bar(), { xCm: 900, yCm: 410 }, true).rotationDeg).toBe(90);
    expect(turnedBlock(bar(), { xCm: 900, yCm: 410 }, false).rotationDeg).toBe(91);
    expect(turnedBlock(bar(), { xCm: 0, yCm: 400 }, true).rotationDeg).toBe(270);
  });
});

describe("ce qui gêne se signale", () => {
  const made = newTable("round", ROOM, []);
  const tables = made === null ? [] : [{ ...made, xCm: 500, yCm: 450 }];

  it("une table contre le bar, ou dans une zone à garder libre", () => {
    const messages = (block: SeatingBlock) =>
      blockWarnings([block], tables).map(({ message }) => message);
    expect(messages(bar({ name: "Bar du fond" }))).toEqual([
      "La table 1 touche « Bar du fond », chaises comprises.",
    ]);
    expect(messages(bar({ kind: "zone" }))).toEqual([
      "La table 1 empiète sur « Zone 1 », chaises comprises.",
    ]);
    expect(messages(bar({ yCm: 60 }))).toEqual([]);
  });
});
