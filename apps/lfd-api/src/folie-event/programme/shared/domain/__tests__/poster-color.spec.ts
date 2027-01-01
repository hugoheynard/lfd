import { posterColorOf } from "../poster-color.js";
import { InvalidPosterColorError } from "../programme-errors.js";

describe("la couleur d'une affiche", () => {
  it("s'écrit en minuscules, sans espaces autour", () => {
    expect(posterColorOf(" #FF5A2B ")).toBe("#ff5a2b");
  });

  it("absente, garde celle en place ; vide ou `null`, l'efface", () => {
    expect(posterColorOf(undefined, "#2350ff")).toBe("#2350ff");
    expect(posterColorOf(undefined)).toBeNull();
    expect(posterColorOf(null, "#2350ff")).toBeNull();
    expect(posterColorOf("  ", "#2350ff")).toBeNull();
  });

  it.each(["rouge", "#fff", "ff5a2b", "#ff5a2b80", "#gg0000", "#ff5a2b;x"])(
    "refuse « %s »",
    (input) => {
      expect(() => posterColorOf(input)).toThrow(InvalidPosterColorError);
    },
  );
});
