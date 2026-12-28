import type { SeatingBlock } from "@lfd/backoffice-contracts";

import { armEnd, blockBounds, blockPath, fittedArms, nodesOf } from "../block-outline";
import {
  bentBlock,
  blockWarnings,
  movedBlock,
  newBlock,
  resizedBlock,
  turnedBlock,
  curvedBar,
  freed,
  outlined,
} from "../blocks";
import { bentSide } from "../free-outline";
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
  leftArm: null,
  rightArm: null,
  texture: "plain",
  outline: [],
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
      blockWarnings([block], tables, ROOM).map(({ message }) => message);
    expect(messages(bar({ name: "Bar du fond" }))).toEqual([
      "La table 1 touche « Bar du fond », chaises comprises.",
    ]);
    expect(messages(bar({ kind: "zone" }))).toEqual([
      "La table 1 empiète sur « Zone 1 », chaises comprises.",
    ]);
    expect(messages(bar({ yCm: 60 }))).toEqual([]);
  });
});

describe("un bloc en L", () => {
  const ELL = { lengthCm: 200, angleDeg: 90, radiusCm: 0 };
  const bent = (over: Partial<SeatingBlock> = {}) => bar({ rightArm: ELL, ...over });
  const small = (xCm: number, yCm: number) => {
    const made = newTable("round", ROOM, []);
    return made === null ? [] : [{ ...made, xCm, yCm, widthCm: 40, lengthCm: 40 }];
  };

  it("se dessine d'un seul trait, arrondi dehors et dedans si on le demande", () => {
    expect(blockPath(bent())).toBe("M150 -35L150 165L80 165L80 35L-150 35L-150 -35Z");
    const round = blockPath(bent({ rightArm: { ...ELL, radiusCm: 100 } }));
    expect(round).toContain("M50 -35A100 100 0 0 1 150 65");
    expect(round).toContain("A30 30 0 0 0 50 35");
  });

  it("son creux est libre, ses deux branches non ; en miroir aussi", () => {
    const count = (block: SeatingBlock, x: number, y: number) =>
      blockWarnings([block], small(x, y), ROOM).length;
    expect(count(bent(), 480, 520)).toBe(0);
    expect(count(bent(), 615, 520)).toBe(1);
    const left = bar({ leftArm: ELL });
    expect(count(left, 520, 520)).toBe(0);
    expect(count(left, 385, 520)).toBe(1);
  });

  it("le bout tiré règle la longueur et l'angle, calé tous les quinze degrés", () => {
    expect(bentBlock(bent(), "right", { xCm: 615, yCm: 665 }, true).rightArm).toEqual({
      ...ELL,
      lengthCm: 300,
    });
    const wanted = armEnd(bent({ rightArm: { ...ELL, angleDeg: 135 } }), "right");
    const open = wanted === null ? bent() : bentBlock(bent(), "right", wanted, true);
    expect(open.rightArm).toEqual({ ...ELL, angleDeg: 135 });
  });

  it("trop court pour sa profondeur, il s'allonge au lieu de se croiser", () => {
    const fitted = fittedArms(
      bent({ widthCm: 20, rightArm: { ...ELL, lengthCm: 5, radiusCm: 900 } }),
    );
    expect(fitted).toMatchObject({ widthCm: 80, rightArm: { lengthCm: 80, radiusCm: 80 } });
  });

  it("en U : une branche à chaque bout, le milieu reste libre", () => {
    const ushape = bar({ leftArm: ELL, rightArm: { ...ELL, lengthCm: 120 } });
    expect(blockPath(ushape)).toBe("M150 -35L150 85L80 85L80 35L-80 35L-80 165L-150 165L-150 -35Z");
    const count = (x: number, y: number) => blockWarnings([ushape], small(x, y), ROOM).length;
    expect([count(500, 520), count(385, 530), count(615, 570)]).toEqual([0, 1, 0]);
    expect(fittedArms({ ...ushape, widthCm: 100 }).widthCm).toBe(160);
  });

  it("entier entre les murs quand on le pose ; élargi au-delà, c'est signalé", () => {
    const { block } = movedBlock(bent(), { xCm: 5000, yCm: 5000 }, [], ROOM, 0);
    expect(block).toMatchObject({ xCm: 850, yCm: 635 });
    const [warning] = blockWarnings([bent({ yCm: 700 })], [], ROOM);
    expect(warning?.message).toBe("« Bar 1 » dépasse de l’espace.");
  });
});

describe("un contour libre", () => {
  const square = freed(bar({ widthCm: 200, lengthCm: 200 }));
  const near = (xCm: number, yCm: number, sideCm = 20) => {
    const made = newTable("rectangle", ROOM, []);
    return made === null ? [] : [{ ...made, xCm, yCm, widthCm: sideCm, lengthCm: sideCm }];
  };

  it("un rectangle ou un U s'ouvre en points sans changer de dessin", () => {
    expect(blockPath(square)).toBe("M100 -100L100 100L-100 100L-100 -100L100 -100Z");
    expect(square).toMatchObject({ xCm: 500, yCm: 400, widthCm: 200, lengthCm: 200 });
    const arm = { lengthCm: 200, angleDeg: 90, radiusCm: 60 };
    const ushape = bar({ leftArm: arm, rightArm: arm });
    const open = freed(ushape);
    expect(open).toMatchObject({ leftArm: null, rightArm: null, widthCm: 300, lengthCm: 200 });
    expect(blockBounds(open)).toMatchObject({ xCm: 500, yCm: 465 });
    expect(nodesOf(ushape)).toHaveLength(10);
  });

  it("un côté courbé passe par le pointeur ; le bloc grandit, le reste ne bouge pas", () => {
    const bent = outlined(square, bentSide(square.outline, 0, { xCm: 160, yCm: 0 }, 0));
    expect(bent).toMatchObject({ xCm: 530, yCm: 400, widthCm: 260, lengthCm: 200 });
    expect(blockPath(bent)).toContain("C");
    expect(blockBounds(bent).widthCm).toBeCloseTo(260, 0);
  });

  it("les tables se comparent à la courbe, creux compris", () => {
    const hollow = outlined(square, bentSide(square.outline, 0, { xCm: 0, yCm: 0 }, 0));
    const count = (x: number, y: number) => blockWarnings([hollow], near(x, y), ROOM).length;
    expect(count(610, 400)).toBe(0);
    expect(count(440, 400)).toBe(1);
  });

  it("redimensionné, le contour s'étire avec lui", () => {
    const wide = resizedBlock(square, { x: 1, y: 1 }, { xCm: 800, yCm: 500 }, ROOM, true);
    expect(wide.widthCm).toBe(400);
    expect(wide.outline.map(({ xCm }) => xCm)).toEqual([200, 200, -200, -200]);
  });

  it("le bar courbe de la bibliothèque tient entre les murs", () => {
    const curved = curvedBar({ xCm: 500, yCm: 5 }, ROOM, []);
    expect(curved.outline).toHaveLength(4);
    expect(blockBounds(curved).yCm - blockBounds(curved).lengthCm / 2).toBeGreaterThanOrEqual(-1);
  });

  it("une zone non concernée est maillée, et une table dedans se signale", () => {
    const room = newBlock("closed", { xCm: 500, yCm: 400 }, ROOM, []);
    expect(room).toMatchObject({ texture: "grid", widthCm: 300 });
    expect(blockWarnings([room], near(500, 400), ROOM)[0]?.message).toContain(
      "empiète sur « Non concernée 1 »",
    );
  });
});
