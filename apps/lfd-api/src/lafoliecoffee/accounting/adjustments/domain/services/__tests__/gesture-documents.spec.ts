import { sameDocument } from "../gesture-documents.js";

describe("sameDocument — l'égalité de valeur de deux documents de geste", () => {
  it("ignore l'ordre des clés", () => {
    expect(
      sameDocument({ regime: "paid", totalCents: 10 }, { totalCents: 10, regime: "paid" }),
    ).toBe(true);
  });

  it.each([
    [{ totalCents: 10 }, { totalCents: 11 }],
    [{ a: 1 }, { a: 1, b: 2 }],
    [{ a: null }, { b: null }],
    [{ a: [1, 2] }, { a: [2, 1] }],
    [{ a: { b: "x" } }, { a: { b: "y" } }],
    [{ a: [1] }, { a: { 0: 1 } }],
  ])("distingue %j de %j", (left, right) => {
    expect(sameDocument(left, right)).toBe(false);
  });

  it("compare les valeurs imbriquées et `null`", () => {
    expect(sameDocument({ a: { b: [1, null] }, c: null }, { c: null, a: { b: [1, null] } })).toBe(
      true,
    );
  });
});
