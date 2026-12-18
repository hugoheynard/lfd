import { generateKeyPairSync, randomBytes } from "node:crypto";

import { parseFolieEventAccessKey, parseFolieEventTicketKeys } from "../folie-event-keys.js";

function pair() {
  const keys = generateKeyPairSync("ed25519");
  return {
    publicKey: keys.publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    privateKey: keys.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"),
  };
}

describe("FOLIE_EVENT_ACCESS_KEY", () => {
  it("absente : rien, l'API démarre", () => {
    expect(parseFolieEventAccessKey(null)).toBeNull();
  });

  it("au moins 32 octets en base64", () => {
    expect(parseFolieEventAccessKey(randomBytes(32).toString("base64"))?.length).toBe(32);
    expect(() => parseFolieEventAccessKey(randomBytes(16).toString("base64"))).toThrow(
      /FOLIE_EVENT_ACCESS_KEY/u,
    );
    expect(() => parseFolieEventAccessKey("pas de la base64 !")).toThrow(/FOLIE_EVENT_ACCESS_KEY/u);
  });
});

describe("FOLIE_EVENT_TICKET_KEYS", () => {
  const signing = { kid: "k2", ...pair() };
  const retired = { kid: "k1", publicKey: pair().publicKey };

  it("absente : rien, l'API démarre", () => {
    expect(parseFolieEventTicketKeys(null)).toBeNull();
  });

  it("une clé qui signe, et des clés qui ne font que vérifier", () => {
    const keys = parseFolieEventTicketKeys(JSON.stringify([retired, signing]));
    expect(keys?.signingKid).toBe("k2");
    expect([...(keys?.publicKeys.keys() ?? [])]).toEqual(["k1", "k2"]);
  });

  it.each([
    ["du texte qui n'est pas du JSON", "k1"],
    ["une liste vide", "[]"],
    ["aucune clé privée", JSON.stringify([retired])],
    ["deux clés privées", JSON.stringify([signing, { kid: "k3", ...pair() }])],
    ["un kid répété", JSON.stringify([signing, { kid: "k2", publicKey: pair().publicKey }])],
    ["un kid illisible", JSON.stringify([{ ...signing, kid: "k.2" }])],
    [
      "une privée qui ne va pas avec sa publique",
      JSON.stringify([{ ...signing, publicKey: pair().publicKey }]),
    ],
    ["une clé qui n'est pas Ed25519", JSON.stringify([{ ...signing, publicKey: "AAAA" }])],
  ])("refuse le démarrage sur %s", (_case, value) => {
    expect(() => parseFolieEventTicketKeys(value)).toThrow(
      /FOLIE_EVENT_TICKET_KEYS est mal formée/u,
    );
  });
});
