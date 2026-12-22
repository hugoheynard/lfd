import { maskEmail, maskPhone } from "../particular-contact-mask.js";
import { phoneMatchKey } from "../phone-match-key.js";

describe("la clé de rapprochement d'un téléphone", () => {
  it.each([
    "06 12 34 56 78",
    "+33 6 12 34 56 78",
    "0033 6.12.34.56.78",
    "+33 (0)6 12 34 56 78",
    "0033 (0) 6 12 34 56 78",
    "+33(0)612345678",
  ])("ramène %s à la forme nationale française", (raw) => {
    expect(phoneMatchKey(raw)).toBe("0612345678");
  });

  it.each(["+44 7911 123456", "0044 7911 123456", "+44 (0)7911 123456", "  +44-7911-123456"])(
    "ramène %s à la forme internationale sans +",
    (raw) => {
      expect(phoneMatchKey(raw)).toBe("447911123456");
    },
  );

  it("garde un numéro étranger en chiffres, sans indicatif français", () => {
    expect(phoneMatchKey("+32 470 12 34 56")).toBe("32470123456");
  });

  it("ne rapproche pas deux indicatifs différents", () => {
    expect(phoneMatchKey("+44 6 12 34 56 78")).not.toBe(phoneMatchKey("+33 6 12 34 56 78"));
    expect(phoneMatchKey("0044 612345678")).not.toBe(phoneMatchKey("0033 612345678"));
  });

  it("garde un numéro national tel quel, sans deviner son pays", () => {
    expect(phoneMatchKey("07911 123456")).toBe("07911123456");
    expect(phoneMatchKey("07911 123456")).not.toBe(phoneMatchKey("+44 7911 123456"));
  });

  it("ignore un + qui n'est pas en tête", () => {
    expect(phoneMatchKey("06 12+34 56 78")).toBe("0612345678");
  });
});

describe("le masque des coordonnées", () => {
  it("ne laisse de l'adresse que la première lettre et le domaine", () => {
    expect(maskEmail("jean.dupont@gmail.com")).toBe("j***@gmail.com");
  });

  it("ne laisse du téléphone que deux chiffres de chaque bout", () => {
    expect(maskPhone("+33 6 12 34 56 78")).toBe("06 •• •• •• 78");
  });

  it("rend vide un téléphone absent, et masque tout un numéro trop court", () => {
    expect(maskPhone("")).toBe("");
    expect(maskPhone("1234")).toBe("••");
  });
});
