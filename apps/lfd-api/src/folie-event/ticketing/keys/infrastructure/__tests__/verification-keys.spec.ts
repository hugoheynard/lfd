import { createPublicKey, generateKeyPairSync } from "node:crypto";

import { parseFolieEventTicketKeys } from "../../../../../platform/config/folie-event-keys.js";
import { TicketingKeysMissingError } from "../../domain/key-errors.js";
import { Ed25519VerificationKeys } from "../ed25519-verification-keys.js";

function keyEntry(kid: string, withPrivate: boolean) {
  const pair = generateKeyPairSync("ed25519");
  const publicKey = pair.publicKey.export({ format: "der", type: "spki" }).toString("base64");
  const privateKey = pair.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
  return withPrivate ? { kid, publicKey, privateKey } : { kid, publicKey };
}

describe("les clés publiques du QR, pour la porte (§ 7.2)", () => {
  it("toutes les clés publiques, celle qui signe comprise, jamais la partie privée", () => {
    const current = keyEntry("k2", true);
    const retired = keyEntry("k1", false);
    const keys = new Ed25519VerificationKeys(
      parseFolieEventTicketKeys(JSON.stringify([retired, current])),
    );
    const published = keys.publicKeys();
    expect(published).toEqual([
      { kid: "k1", spki: retired.publicKey },
      { kid: "k2", spki: current.publicKey },
    ]);
    expect(JSON.stringify(published)).not.toContain(current.privateKey);
    for (const { spki } of published) {
      const key = createPublicKey({
        key: Buffer.from(spki, "base64"),
        format: "der",
        type: "spki",
      });
      expect(key.asymmetricKeyType).toBe("ed25519");
    }
  });

  it("sans clés posées : le refus nommé, pas une liste vide", () => {
    expect(() => new Ed25519VerificationKeys(null).publicKeys()).toThrow(TicketingKeysMissingError);
  });
});
