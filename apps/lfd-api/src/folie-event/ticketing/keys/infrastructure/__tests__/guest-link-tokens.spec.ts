import { randomBytes } from "node:crypto";

import { TicketingKeysMissingError } from "../../domain/key-errors.js";
import { HmacAccessTokens } from "../hmac-access-tokens.js";
import { HmacGuestLinkTokens } from "../hmac-guest-link-tokens.js";

const KEY = randomBytes(32);
const links = new HmacGuestLinkTokens(KEY);
const access = new HmacAccessTokens(KEY);
const LINK = { ticketId: "tk1", rev: 3 };

describe("le lien d'un convive", () => {
  it("rouvre son billet et son numéro ; retouché, il n'ouvre rien", () => {
    const token = links.issue(LINK);
    expect(links.open(token)).toEqual(LINK);
    for (const forged of [
      token.replace("tk1", "tk2"),
      token.replace(".3.", ".4."),
      `${token}x`,
      token.slice(0, -1),
      "tk1.3.",
      "",
    ]) {
      expect(links.open(forged)).toBeNull();
    }
    expect(new HmacGuestLinkTokens(randomBytes(32)).open(token)).toBeNull();
  });

  it("n'est pas un lien d'accès, et l'inverse, sous la même clé", () => {
    expect(access.open(links.issue(LINK))).toBeNull();
    for (const kind of ["registration", "purchase", "offer"] as const) {
      expect(links.open(access.issue({ kind, id: "tk1" }))).toBeNull();
      expect(links.open(access.issue({ kind, id: "tk1.3" }))).toBeNull();
    }
  });

  it("sans clé, refuse de signer et d'ouvrir", () => {
    const missing = new HmacGuestLinkTokens(null);
    expect(() => missing.issue(LINK)).toThrow(TicketingKeysMissingError);
    expect(() => missing.open("x")).toThrow(TicketingKeysMissingError);
  });
});
