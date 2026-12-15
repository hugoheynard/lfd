import { InvalidBinCodeError } from "../../errors/location-errors.js";
import { binCode } from "../bin-code.js";

describe("binCode", () => {
  it("normalise : sans espaces autour, en majuscules", () => {
    expect(binCode("  a-03-2 ")).toBe("A-03-2");
    expect(binCode("r1/e2.n3_b")).toBe("R1/E2.N3_B");
  });

  it.each(["", "   ", "A 03", "-A", "É-1", "A".repeat(33)])("refuse « %s »", (input) => {
    expect(() => binCode(input)).toThrow(InvalidBinCodeError);
  });

  it("accepte 32 caractères", () => {
    expect(binCode("A".repeat(32))).toHaveLength(32);
  });
});
