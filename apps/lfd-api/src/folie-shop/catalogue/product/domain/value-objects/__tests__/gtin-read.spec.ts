import { Gtin } from "../gtin.js";

describe("un code lu à la douchette", () => {
  it("l'UPC-A et l'EAN-13 du même article ont la même clé", () => {
    expect(Gtin.read("036000291452")?.key).toBe("00036000291452");
    expect(Gtin.read("0036000291452")?.key).toBe("00036000291452");
  });

  it.each(["036000291453", "TSH-001-M", "", "00000000", "0360002914520000"])(
    "« %s » n'est pas un code-barres, et ne lève rien",
    (code) => {
      expect(Gtin.read(code)).toBeNull();
    },
  );
});
