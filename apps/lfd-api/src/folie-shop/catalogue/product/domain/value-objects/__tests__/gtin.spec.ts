import { InvalidGtinError } from "../../errors/detail-errors.js";
import { Gtin } from "../gtin.js";

describe("Gtin", () => {
  it.each([
    ["GTIN-8 (EAN-8)", "96385074"],
    ["GTIN-12 (UPC-A)", "036000291452"],
    ["GTIN-13 (EAN-13)", "4006381333931"],
    ["GTIN-13 de l'exemple GS1", "5901234123457"],
    ["GTIN-14", "10012345678902"],
  ])("accepte un %s réel : %s", (_kind, code) => {
    expect(Gtin.of(code).value).toBe(code);
  });

  it("range le code tel que saisi, sans le bourrer à 14 chiffres", () => {
    expect(Gtin.of("4006381333931").value).toBe("4006381333931");
    expect(Gtin.of("4006381333931").key).toBe("04006381333931");
  });

  it("un UPC-A et l'EAN-13 qui le complète d'un zéro sont le même article", () => {
    const upc = Gtin.of("036000291452");
    const ean = Gtin.of("0036000291452");

    expect(upc.equals(ean)).toBe(true);
    expect(upc.key).toBe(ean.key);
    expect(upc.equals(Gtin.of("4006381333931"))).toBe(false);
  });

  it.each([["4006381333932"], ["96385075"], ["036000291453"], ["10012345678901"]])(
    "refuse %s : la clé de contrôle ne correspond pas",
    (code) => {
      expect(() => Gtin.of(code)).toThrow(InvalidGtinError);
      expect(() => Gtin.of(code)).toThrow(/clé de contrôle ne correspond pas/u);
    },
  );

  it.each([
    ["des lettres", "40063813339A1"],
    ["des espaces", "4006381 333931"],
    ["une espace en tête", " 4006381333931"],
    ["un tiret", "400-6381333931"],
    ["9 chiffres", "123456789"],
    ["10 chiffres", "1234567890"],
    ["11 chiffres", "12345678901"],
    ["15 chiffres", "100123456789020"],
    ["rien", ""],
  ])("refuse %s comme une forme fausse, sans parler de clé", (_case, code) => {
    expect(() => Gtin.of(code)).toThrow(/8, 12, 13 ou 14 chiffres/u);
  });

  // Une clé mod 10 à poids 3/1 voit TOUTE erreur d'un seul chiffre : on
  // éprouve chaque position de chaque longueur, pas seulement le dernier.
  it.each(["96385074", "036000291452", "4006381333931", "10012345678902"])(
    "%s : changer un seul chiffre, à n'importe quelle position, le rend invalide",
    (code) => {
      [...code].forEach((digit, index) => {
        const wrong = `${code.slice(0, index)}${String((Number(digit) + 1) % 10)}${code.slice(index + 1)}`;
        expect(() => Gtin.of(wrong)).toThrow(InvalidGtinError);
      });
    },
  );

  it("les vrais codes d'autres longueurs et d'autres clés sont acceptés (clé 0 comprise)", () => {
    // 73513537 (EAN-8), 012345678905 (UPC-A), 9780306406157 (ISBN-13, clé 7),
    // 00012345678905 (le GTIN-14 de l'UPC-A précédent), 4006381333900 (clé 0).
    ["73513537", "012345678905", "9780306406157", "00012345678905", "4006381333900"].forEach(
      (code) => {
        expect(Gtin.of(code).value).toBe(code);
      },
    );
  });

  it("le GTIN-14 de l'UPC-A, son UPC-A et son EAN-13 sont un seul article", () => {
    const upc = Gtin.of("012345678905");
    expect(upc.equals(Gtin.of("0012345678905"))).toBe(true);
    expect(upc.equals(Gtin.of("00012345678905"))).toBe(true);
  });

  it("un GTIN-8 est le même article que son GTIN-13 complété de zéros", () => {
    expect(Gtin.of("96385074").equals(Gtin.of("0000096385074"))).toBe(true);
    expect(Gtin.of("96385074").key).toBe("00000096385074");
  });

  it("un GTIN-14 à indicateur non nul n'est PAS l'EAN-13 qui lui ressemble", () => {
    // 10012345678902 = indicateur 1 + 001234567890 ; ne se confond pas avec l'EAN-13 0012345678905.
    expect(Gtin.of("10012345678902").equals(Gtin.of("0012345678905"))).toBe(false);
  });

  it.each([
    ["des chiffres arabes-indiens", "٤٠٠٦٣٨١٣٣٣٩٣١"],
    ["des chiffres pleine chasse", "４００６３８１３３３９３１"],
    ["un retour à la ligne final", "4006381333931\n"],
    ["une espace finale", "4006381333931 "],
    ["un signe plus", "+4006381333931"],
    ["une notation scientifique", "4.006381333931"],
  ])("refuse %s comme une forme fausse", (_case, code) => {
    expect(() => Gtin.of(code)).toThrow(/8, 12, 13 ou 14 chiffres/u);
  });

  it("refuse 7 et 0 chiffre, même quand la clé tomberait juste", () => {
    expect(() => Gtin.of("0")).toThrow(/8, 12, 13 ou 14 chiffres/u);
    expect(() => Gtin.of("0000000")).toThrow(/8, 12, 13 ou 14 chiffres/u);
  });
});

/**
 * Régression : un code fait de zéros passait (clé juste), et tous les GTIN-8
 * de zéros se confondaient en un seul article.
 */
describe("Gtin — les codes de zéros", () => {
  it.each(["00000000", "000000000000", "0000000000000", "00000000000000"])("refuse %s", (raw) => {
    expect(() => Gtin.of(raw)).toThrow(InvalidGtinError);
  });
});
