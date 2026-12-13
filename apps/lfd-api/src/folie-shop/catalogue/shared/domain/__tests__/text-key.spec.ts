import { textKey } from "../text-key.js";

describe("textKey", () => {
  it("confond les accents, la casse et les espaces", () => {
    expect(textKey("  Écru  Naturel ")).toBe(textKey("ecru naturel"));
  });

  it("distingue deux mots collés de deux mots séparés", () => {
    expect(textKey("Bleu nuit")).not.toBe(textKey("Bleunuit"));
  });
});
