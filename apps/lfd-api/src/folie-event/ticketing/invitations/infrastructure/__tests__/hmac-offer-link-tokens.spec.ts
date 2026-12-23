import { TicketingKeysMissingError } from "../../../keys/domain/key-errors.js";
import { HmacAccessTokens } from "../../../keys/infrastructure/hmac-access-tokens.js";
import { HmacOfferLinkTokens } from "../hmac-offer-link-tokens.js";

const KEY = Buffer.alloc(32, 7);

describe("le jeton d'une invitation", () => {
  const tokens = new HmacOfferLinkTokens(KEY);

  it("ouvre son lien, et rien d'un caractère changé", () => {
    const token = tokens.issue("l1");
    expect(tokens.open(token)).toBe("l1");
    expect(tokens.open(token.replace("l1", "l2"))).toBeNull();
    expect(tokens.open(`${token}x`)).toBeNull();
    for (const broken of ["", "l1", "l1.", ".x", "a.b.c"]) {
      expect(tokens.open(broken)).toBeNull();
    }
  });

  it("n'ouvre pas « mes billets », ni l'inverse", () => {
    const access = new HmacAccessTokens(KEY);
    expect(access.open(tokens.issue("l1"))).toBeNull();
    expect(tokens.open(access.issue({ kind: "offer", id: "l1" }))).toBeNull();
  });

  it("sans clé, le dit au lieu de signer", () => {
    expect(() => new HmacOfferLinkTokens(null).issue("l1")).toThrow(TicketingKeysMissingError);
  });
});
