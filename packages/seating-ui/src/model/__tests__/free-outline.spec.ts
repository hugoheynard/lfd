import {
  bentSide,
  isSmooth,
  movedHandle,
  movedNode,
  nodeAt,
  outlinePath,
  recentred,
  sideMiddle,
  softened,
  splitSide,
  withoutNode,
} from "../free-outline";

const at = (xCm: number, yCm: number) => nodeAt({ xCm, yCm });
const TRIANGLE = [at(0, 0), at(100, 0), at(0, 100)];

describe("les points d'un contour", () => {
  it("un point s'aligne sur l'aplomb d'un autre, sinon sur le pas ; aimant coupé, au plus fin", () => {
    expect(movedNode(TRIANGLE, 2, { xCm: 96, yCm: 143 }, 8)[2]).toEqual(at(100, 145));
    expect(movedNode(TRIANGLE, 2, { xCm: 96, yCm: 143 }, 0)[2]).toEqual(at(96, 143));
  });

  it("il en reste trois au moins", () => {
    expect(withoutNode(TRIANGLE, 0)).toBe(TRIANGLE);
    expect(withoutNode([...TRIANGLE, at(5, 5)], 3)).toEqual(TRIANGLE);
  });

  it("un point ajouté ne change pas la courbe", () => {
    const bent = bentSide(TRIANGLE, 0, { xCm: 50, yCm: -40 }, 0);
    const split = splitSide(bent, 0);
    expect(split).toHaveLength(4);
    expect(split[1]).toMatchObject({ xCm: 50, yCm: -40 });
    expect(isSmooth(split[1] ?? at(0, 0))).toBe(true);
    expect(recentred(split)).toMatchObject({ widthCm: 100, lengthCm: 140 });
  });
});

describe("les courbes de Bézier", () => {
  it("un côté passe par où on le mène, et se redresse près de la corde", () => {
    const bent = bentSide(TRIANGLE, 0, { xCm: 50, yCm: -40 }, 8);
    const middle = sideMiddle(bent, 0);
    expect(middle?.xCm).toBeCloseTo(50, 0);
    expect(middle?.yCm).toBeCloseTo(-40, 0);
    expect(outlinePath(bentSide(bent, 0, { xCm: 52, yCm: 3 }, 8))).toBe(outlinePath(TRIANGLE));
  });

  it("adoucir donne deux poignées opposées ; anguleux les retire", () => {
    const soft = softened(TRIANGLE, 0, true);
    expect(isSmooth(soft[0] ?? at(0, 0))).toBe(true);
    expect(softened(soft, 0, false)).toEqual(TRIANGLE);
  });

  it("une poignée entraîne celle d'en face, sauf si on casse la courbe", () => {
    const soft = [nodeAt({ xCm: 0, yCm: 0 }, { xCm: -30, yCm: 0 }, { xCm: 30, yCm: 0 })];
    const nodes = [...soft, at(100, 0), at(0, 100)];
    expect(movedHandle(nodes, 0, "out", { xCm: 0, yCm: 60 }, false)[0]).toMatchObject({
      outYCm: 60,
      inXCm: 0,
      inYCm: -30,
    });
    expect(movedHandle(nodes, 0, "out", { xCm: 0, yCm: 60 }, true)[0]).toMatchObject({
      outYCm: 60,
      inXCm: -30,
      inYCm: 0,
    });
  });
});
