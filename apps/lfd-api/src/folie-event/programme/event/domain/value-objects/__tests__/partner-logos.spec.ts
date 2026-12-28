import {
  checkedPartnerLogos,
  InvalidPartnerLogosError,
  MAX_PARTNER_LOGOS,
  samePartnerLogos,
  sayPartnerLogo,
  type PartnerLogo,
} from "../partner-logos.js";

const logo = (over: Partial<PartnerLogo> = {}): PartnerLogo => ({
  name: "Ricard",
  logoUrl: "https://media.test/ricard.webp",
  website: "https://ricard.com/",
  ...over,
});

describe("les logos des partenaires", () => {
  it("nettoie ce qui se saisit ; un champ vide est absent", () => {
    expect(checkedPartnerLogos([logo({ name: " Ricard ", logoUrl: " ", website: "" })])).toEqual([
      { name: "Ricard", logoUrl: null, website: null },
    ]);
  });

  it.each([
    "http://ricard.com",
    "ricard.com",
    "javascript:alert(1)",
    "https://moi:secret@ricard.com",
    `https://ricard.com/${"a".repeat(300)}`,
  ])("refuse le site %s", (website) => {
    expect(() => checkedPartnerLogos([logo({ website })])).toThrow(InvalidPartnerLogosError);
  });

  it("refuse un nom vide ou trop long, et deux fois le même", () => {
    expect(() => checkedPartnerLogos([logo({ name: " " })])).toThrow(InvalidPartnerLogosError);
    expect(() => checkedPartnerLogos([logo({ name: "a".repeat(81) })])).toThrow(
      InvalidPartnerLogosError,
    );
    expect(() => checkedPartnerLogos([logo(), logo({ name: "RICARD" })])).toThrow(/deux fois/u);
  });

  it("douze au plus", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, i) => logo({ name: `P${String(i)}` }));
    expect(checkedPartnerLogos(many(MAX_PARTNER_LOGOS))).toHaveLength(MAX_PARTNER_LOGOS);
    expect(() => checkedPartnerLogos(many(MAX_PARTNER_LOGOS + 1))).toThrow(
      InvalidPartnerLogosError,
    );
  });

  it("l'ordre compte, et le journal le dit en mots", () => {
    const [a, b] = [logo(), logo({ name: "Evian", logoUrl: null, website: null })];
    expect(samePartnerLogos([a, b], [a, b])).toBe(true);
    expect(samePartnerLogos([a, b], [b, a])).toBe(false);
    expect([a, b].map(sayPartnerLogo)).toEqual([
      "Ricard (https://ricard.com/)",
      "Evian, sans logo",
    ]);
  });
});
