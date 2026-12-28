import { TicketingKeysMissingError } from "../../../keys/domain/key-errors.js";
import { keyScene, readyKeyScene } from "../../../keys/infrastructure/__tests__/key-scene.js";
import { HmacOfferLinkTokens } from "../hmac-offer-link-tokens.js";

describe("le jeton d'une invitation", () => {
  it("ouvre son lien, et rien d'un caractère changé", async () => {
    const tokens = new HmacOfferLinkTokens((await readyKeyScene()).keyring);
    const token = tokens.issue("l1");
    expect(tokens.open(token)).toBe("l1");
    expect(tokens.open(token.replace("l1", "l2"))).toBeNull();
    expect(tokens.open(`${token}x`)).toBeNull();
    for (const broken of ["", "l1", "l1.", ".x", "a.b.c"]) {
      expect(tokens.open(broken)).toBeNull();
    }
  });

  it("n'ouvre pas « mes billets », ni l'inverse", async () => {
    const { keyring, access } = await readyKeyScene();
    const tokens = new HmacOfferLinkTokens(keyring);
    expect(access.open(tokens.issue("l1"))).toBeNull();
    expect(tokens.open(access.issue({ kind: "offer", id: "l1" }))).toBeNull();
  });

  it("s'ouvre encore après un changement de clé, plus après son retrait", async () => {
    const { keyring, rotate, withdraw, kidOf } = await readyKeyScene();
    const tokens = new HmacOfferLinkTokens(keyring);
    const old = kidOf("access_link");
    const sent = tokens.issue("l1");
    await rotate("access_link");
    expect(tokens.open(sent)).toBe("l1");
    await withdraw("access_link", old);
    expect(tokens.open(sent)).toBeNull();
  });

  it("sans clé, le dit au lieu de signer", () => {
    const tokens = new HmacOfferLinkTokens(keyScene().keyring);
    expect(() => tokens.issue("l1")).toThrow(TicketingKeysMissingError);
  });
});
