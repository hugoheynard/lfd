import { InvalidSizeCodeError } from "../../errors/size-chart-errors.js";
import { SizeCode } from "../size-code.js";

describe("SizeCode", () => {
  it("rogne la saisie", () => {
    expect(SizeCode.of("  XL ").value).toBe("XL");
  });

  it("compare sans casse", () => {
    expect(SizeCode.of("m").sameAs(SizeCode.of("M"))).toBe(true);
    expect(SizeCode.of("M").sameAs(SizeCode.of("L"))).toBe(false);
  });

  it.each([[""], ["   "], ["X".repeat(21)]])("refuse « %s »", (raw) => {
    expect(() => SizeCode.of(raw)).toThrow(InvalidSizeCodeError);
  });

  it("accepte vingt caractères", () => {
    expect(SizeCode.of("X".repeat(20)).value).toHaveLength(20);
  });
});

describe("SizeCode — frontières", () => {
  it("refuse vingt et un caractères, et un code blanc", () => {
    expect(() => SizeCode.of("A".repeat(21))).toThrow(InvalidSizeCodeError);
    expect(() => SizeCode.of("   ")).toThrow(InvalidSizeCodeError);
  });

  it("mesure la longueur après rognage", () => {
    expect(SizeCode.of(` ${"A".repeat(20)} `).value).toBe("A".repeat(20));
  });

  it("ne confond pas « 3M » et « 3 M », ni « XS » et « S »", () => {
    expect(SizeCode.of("3M").sameAs(SizeCode.of("3 M"))).toBe(false);
    expect(SizeCode.of("XS").sameAs(SizeCode.of("S"))).toBe(false);
  });

  it("compare une saisie brute rognée, sans la valider", () => {
    expect(SizeCode.keyOf("  xl ")).toBe(SizeCode.of("XL").key);
    expect(SizeCode.keyOf("")).toBe("");
  });
});
