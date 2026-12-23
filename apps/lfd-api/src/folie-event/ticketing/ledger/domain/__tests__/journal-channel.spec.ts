import { journalChannel } from "../journal-channel.js";

describe("journalChannel — par où l'argent est venu", () => {
  it("nomme le compte qui a reçu la carte, abrégé comme au journal du commerce", () => {
    expect(journalChannel({ means: "card_paid" }, ["lfc-stripe"])).toBe("stripe_lfc");
    expect(journalChannel({ means: "card_paid" }, ["lfc-caisse-epargne"])).toBe("ce_lfc");
  });

  it("écrit sous son nom un compte sans abréviation", () => {
    expect(journalChannel({ means: "card_paid" }, ["folie-stripe"])).toBe("folie-stripe");
  });

  it("joint deux comptes, sans répéter le même", () => {
    expect(journalChannel({ means: "card_paid" }, ["a", "lfc-stripe", "a"])).toBe("a+stripe_lfc");
  });

  it("reste vide quand aucun paiement n'est connu, ou que rien n'est dû", () => {
    expect(journalChannel({ means: "card_paid" }, [])).toBe("");
    expect(journalChannel({ means: "none" }, ["folie-stripe"])).toBe("");
  });

  it.each([
    ["card_due", "lien"],
    ["direct_debit", "prelevement"],
    ["bank_transfer", "virement"],
  ] as const)("%s s'écrit %s, sans citer de compte", (means, channel) => {
    expect(journalChannel({ means }, ["folie-stripe"])).toBe(channel);
  });
});
