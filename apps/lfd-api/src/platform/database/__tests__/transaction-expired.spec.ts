import { isTransactionExpired } from "../unit-of-work.js";

/**
 * `onTimeout` ne remplace que l'expiration de la transaction : toute autre
 * erreur (un refus métier levé dedans) passe telle quelle.
 */
describe("isTransactionExpired", () => {
  it("reconnaît le code d'une transaction expirée", () => {
    expect(isTransactionExpired({ code: "P2028", message: "Transaction already closed" })).toBe(
      true,
    );
  });

  it("laisse passer toute autre erreur", () => {
    expect(isTransactionExpired({ code: "P2002" })).toBe(false);
    expect(isTransactionExpired(new TypeError("refusé"))).toBe(false);
    expect(isTransactionExpired(null)).toBe(false);
  });
});
