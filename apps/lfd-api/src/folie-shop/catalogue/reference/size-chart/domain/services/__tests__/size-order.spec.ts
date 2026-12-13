import type { Size } from "../../entities/size.js";
import { SizeOrderNotAPermutationError } from "../../errors/size-chart-errors.js";
import { SizeCode } from "../../value-objects/size-code.js";
import { sizeOrderOf } from "../size-order.js";

const size = (code: string): Size => ({
  id: code,
  code: SizeCode.of(code),
  label: null,
  retired: false,
  measurements: [],
});

describe("sizeOrderOf", () => {
  const sizes = [size("S"), size("M"), size("L")];

  it("rend les tailles dans l'ordre des codes, sans casse", () => {
    expect(sizeOrderOf(sizes, ["l", "S", "m"]).map((s) => s.id)).toEqual(["L", "S", "M"]);
  });

  it("nomme ce qui manque et ce qui est en trop", () => {
    expect(() => sizeOrderOf(sizes, ["S", "S", "XL"])).toThrow(
      /manquantes : M, L ; inconnues ou en double : S, XL/u,
    );
  });

  it("refuse une liste vide", () => {
    expect(() => sizeOrderOf(sizes, [])).toThrow(SizeOrderNotAPermutationError);
  });
});

describe("sizeOrderOf — frontières", () => {
  const retired = (code: string): Size => ({ ...size(code), retired: true });
  const sizes = [size("S"), retired("M"), size("L")];

  it("garde la taille retirée à la place qu'on lui donne", () => {
    expect(sizeOrderOf(sizes, ["M", "S", "L"]).map((s) => s.id)).toEqual(["M", "S", "L"]);
  });

  it("refuse un ordre qui omet la taille retirée, et la nomme", () => {
    expect(() => sizeOrderOf(sizes, ["S", "L"])).toThrow(/manquantes : M\b/u);
  });

  it("refuse le même code écrit en deux casses", () => {
    expect(() => sizeOrderOf(sizes, ["S", "s", "M", "L"])).toThrow(SizeOrderNotAPermutationError);
  });

  it("tolère des espaces autour des codes", () => {
    expect(sizeOrderOf(sizes, [" L ", "S", "M"]).map((s) => s.id)).toEqual(["L", "S", "M"]);
  });

  it("ne modifie pas les tailles reçues", () => {
    const before = sizes.map((s) => s.id);

    sizeOrderOf(sizes, ["L", "M", "S"]);

    expect(sizes.map((s) => s.id)).toEqual(before);
  });
});
