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
  });
});
