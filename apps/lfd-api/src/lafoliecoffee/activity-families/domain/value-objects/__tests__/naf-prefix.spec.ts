import { InvalidNafPrefixError } from "../../errors/activity-family-errors.js";
import { NafPrefix, normalizeNafCode } from "../naf-prefix.js";

describe("un début de code NAF", () => {
  it.each([
    ["56", "56"],
    ["56.1", "561"],
    ["56.10", "5610"],
    [" 56.10a ", "5610A"],
    ["5630Z", "5630Z"],
  ])("normalise %s en %s", (raw, value) => {
    expect(NafPrefix.create(raw).value).toBe(value);
  });

  it.each(["", "5", "ABC", "56.10AB", "561000", "56-10", "5A"])("refuse « %s »", (raw) => {
    expect(() => NafPrefix.create(raw)).toThrow(InvalidNafPrefixError);
  });

  it("cite la saisie dans son refus", () => {
    expect(() => NafPrefix.create("56-10")).toThrow(/« 56-10 »/u);
  });

  it("couvre un code qui commence par lui, et seulement celui-là", () => {
    const prefix = NafPrefix.create("56.1");
    expect(prefix.covers(normalizeNafCode("56.10A"))).toBe(true);
    expect(prefix.covers(normalizeNafCode("56.30Z"))).toBe(false);
  });

  it("recouvre un début plus long qui le prolonge, et un début identique", () => {
    expect(NafPrefix.create("56").overlaps(NafPrefix.create("56.10"))).toBe(true);
    expect(NafPrefix.create("56.10").overlaps(NafPrefix.create("56"))).toBe(true);
    expect(NafPrefix.create("561").overlaps(NafPrefix.create("56.1"))).toBe(true);
    expect(NafPrefix.create("561").overlaps(NafPrefix.create("5630"))).toBe(false);
  });
});
