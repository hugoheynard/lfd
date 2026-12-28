import type { SeatingOutlineNode } from "@lfd/backoffice-contracts";

import type { FloorSize } from "./geometry";
import { nodeAt } from "./free-outline";

/** Rond ou ovale, ou un demi-rond dont le côté plat est en bas. */
export type RoundShape = "round" | "half";

/** La poignée qui fait d'un quart de contour un quart de cercle. */
const QUARTER = 0.5523;
/** Des centimètres entiers : le même rond se redessine à un centimètre près. */
const SLACK_CM = 1;

/** Le contour rond qui remplit ce rectangle, dans son repère. */
export function roundNodes(
  shape: RoundShape,
  { widthCm, lengthCm }: FloorSize,
): readonly SeatingOutlineNode[] {
  const [x, y] = [widthCm / 2, lengthCm / 2];
  const across = x * QUARTER;
  if (shape === "half") {
    const rise = lengthCm * QUARTER;
    return [
      nodeAt({ xCm: 0, yCm: -y }, { xCm: -across, yCm: 0 }, { xCm: across, yCm: 0 }),
      nodeAt({ xCm: x, yCm: y }, { xCm: 0, yCm: -rise }),
      nodeAt({ xCm: -x, yCm: y }, undefined, { xCm: 0, yCm: -rise }),
    ];
  }
  const along = y * QUARTER;
  return [
    nodeAt({ xCm: 0, yCm: -y }, { xCm: -across, yCm: 0 }, { xCm: across, yCm: 0 }),
    nodeAt({ xCm: x, yCm: 0 }, { xCm: 0, yCm: -along }, { xCm: 0, yCm: along }),
    nodeAt({ xCm: 0, yCm: y }, { xCm: across, yCm: 0 }, { xCm: -across, yCm: 0 }),
    nodeAt({ xCm: -x, yCm: 0 }, { xCm: 0, yCm: along }, { xCm: 0, yCm: -along }),
  ];
}

/** La forme ronde que ce contour dessine encore ; `null` : il a été repris à la main. */
export function roundShapeOf(
  outline: readonly SeatingOutlineNode[],
  size: FloorSize,
): RoundShape | null {
  return (
    (["round", "half"] as const).find((shape) => alike(outline, roundNodes(shape, size))) ?? null
  );
}

function alike(a: readonly SeatingOutlineNode[], b: readonly SeatingOutlineNode[]): boolean {
  return (
    a.length === b.length &&
    a.every((node, index) => {
      const other = b[index];
      return (
        other !== undefined &&
        [
          node.xCm - other.xCm,
          node.yCm - other.yCm,
          node.inXCm - other.inXCm,
          node.inYCm - other.inYCm,
          node.outXCm - other.outXCm,
          node.outYCm - other.outYCm,
        ].every((gap) => Math.abs(gap) <= SLACK_CM)
      );
    })
  );
}
