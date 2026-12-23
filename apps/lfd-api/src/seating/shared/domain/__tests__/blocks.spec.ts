import { checkedBlocks, sameBlocks, type Block } from "../blocks.js";
import { BlockNumberTakenError, InvalidBlockError, TooManyBlocksError } from "../layout-errors.js";

const FLOOR = { widthCm: 1_000, lengthCm: 600 };
const block = (over: Partial<Block> = {}): Block => ({
  number: 1,
  kind: "bar",
  name: "",
  xCm: 500,
  yCm: 300,
  widthCm: 300,
  lengthCm: 70,
  rotationDeg: 0,
  leftArm: null,
  rightArm: null,
  texture: "plain",
  outline: [],
  ...over,
});
const check = (...blocks: Block[]) => checkedBlocks(blocks, FLOOR);

describe("bars, meubles et zones", () => {
  it("se rangent, le nom rogné ; contre un mur, un coin peut dépasser", () => {
    expect(check(block({ name: " Bar du fond ", xCm: 0, rotationDeg: 45 }))).toEqual([
      block({ name: "Bar du fond", xCm: 0, rotationDeg: 45 }),
    ]);
  });

  it("ont des côtés, une rotation et un centre qui se tiennent", () => {
    const wrong: readonly Partial<Block>[] = [
      { widthCm: 9 },
      { lengthCm: 20_001 },
      { widthCm: 70.5 },
      { rotationDeg: 360 },
      { xCm: 1_001 },
      { yCm: -1 },
      { name: "a".repeat(61) },
      { number: 0 },
    ];
    for (const over of wrong) {
      expect(() => check(block(over))).toThrow(InvalidBlockError);
    }
  });

  it("en L ou en U : l'angle, la longueur des branches et l'arrondi se tiennent", () => {
    const arm = { lengthCm: 200, angleDeg: 90, radiusCm: 100 };
    const ushape = block({ leftArm: arm, rightArm: { ...arm, angleDeg: 120 } });
    expect(check(ushape)).toEqual([ushape]);
    expect(check(block({ rightArm: { ...arm, lengthCm: 70, radiusCm: 0 } }))).toHaveLength(1);
    const wrong = [
      { angleDeg: 44 },
      { angleDeg: 171 },
      { lengthCm: 69, radiusCm: 0 },
      { radiusCm: 201 },
      { radiusCm: -1 },
    ];
    for (const over of wrong) {
      expect(() => check(block({ rightArm: { ...arm, ...over } }))).toThrow(InvalidBlockError);
    }
    const sharp = { ...arm, radiusCm: 0 };
    expect(check(block({ widthCm: 140, leftArm: sharp, rightArm: sharp }))).toHaveLength(1);
    expect(() => check(block({ widthCm: 139, leftArm: sharp, rightArm: sharp }))).toThrow(
      /corps est trop court/,
    );
    const round = { ...arm, radiusCm: 160 };
    expect(() => check(block({ leftArm: round, rightArm: round }))).toThrow(/arrondis/);
  });

  it("un contour libre : trois points au moins, dans ses dimensions, sans branche", () => {
    const node = (xCm: number, yCm: number, outYCm = 0) => ({
      ...{ xCm, yCm, inXCm: 0, inYCm: 0 },
      ...{ outXCm: 0, outYCm },
    });
    const outline = [node(-150, 35), node(0, -35, -20), node(150, 35)];
    expect(check(block({ outline }))).toEqual([block({ outline })]);
    const arm = { lengthCm: 200, angleDeg: 90, radiusCm: 0 };
    const wrong: readonly Partial<Block>[] = [
      { outline: outline.slice(1) },
      { outline, leftArm: arm },
      { outline: [...outline, node(153, 0)] },
      { outline: [...outline, node(0.5, 0)] },
      { outline: Array.from({ length: 61 }, () => node(0, 0)) },
    ];
    for (const over of wrong) {
      expect(() => check(block(over))).toThrow(InvalidBlockError);
    }
    expect(sameBlocks([block({ outline })], [block()])).toBe(false);
  });

  it("le refus nomme l'objet", () => {
    expect(() => check(block({ kind: "zone", number: 4, xCm: -1 }))).toThrow(/^Zone 4 :/);
  });

  it("ont chacun leur numéro, et un nombre raisonnable", () => {
    expect(() => check(block(), block())).toThrow(BlockNumberTakenError);
    const many = Array.from({ length: 81 }, (_, index) => block({ number: index + 1 }));
    expect(() => check(...many)).toThrow(TooManyBlocksError);
  });

  it("se comparent champ par champ", () => {
    expect(sameBlocks([block()], [block()])).toBe(true);
    expect(sameBlocks([block()], [block({ kind: "furniture" })])).toBe(false);
    expect(sameBlocks([block()], [block({ texture: "dots" })])).toBe(false);
    const leftArm = { lengthCm: 200, angleDeg: 90, radiusCm: 0 };
    expect(sameBlocks([block()], [block({ leftArm })])).toBe(false);
  });
});
