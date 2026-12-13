import { InvalidHexColourError } from "../../errors/colour-errors.js";
import { HexColour } from "../hex-colour.js";

describe("HexColour", () => {
  it("range en majuscules, rogné", () => {
    expect(HexColour.of(" #1a1a1a ").value).toBe("#1A1A1A");
  });

  it("compare la valeur rangée", () => {
    expect(HexColour.of("#abcdef").equals(HexColour.of("#ABCDEF"))).toBe(true);
  });

  it.each([["1A1A1A"], ["#1A1A"], ["#1A1A1A1A"], ["#GGGGGG"], [""], ["#12"]])(
    "refuse « %s »",
    (raw) => {
      expect(() => HexColour.of(raw)).toThrow(InvalidHexColourError);
    },
  );
});

describe("HexColour — frontières de la forme", () => {
  it.each(["#FFF", "#fff", "#12345", "#1234567", "FFFFFF", "#GGGGGG", "#12 456", "", "#"])(
    "refuse « %s »",
    (raw) => {
      expect(() => HexColour.of(raw)).toThrow(InvalidHexColourError);
    },
  );

  it("accepte le noir et le blanc, minuscules ou majuscules, avec des espaces autour", () => {
    expect(HexColour.of("#000000").value).toBe("#000000");
    expect(HexColour.of(" #ffffff\n").value).toBe("#FFFFFF");
    expect(HexColour.of("#aBcDeF").value).toBe("#ABCDEF");
  });
});
