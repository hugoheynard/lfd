import { generateKeyPairSync, randomBytes } from "node:crypto";

import { parseFolieEventTicketKeys } from "../../../../../platform/config/folie-event-keys.js";
import { TicketingKeysMissingError } from "../../domain/key-errors.js";
import { Ed25519TicketSigner } from "../ed25519-ticket-signer.js";
import { HmacAccessTokens } from "../hmac-access-tokens.js";

function keyEntry(kid: string, withPrivate: boolean) {
  const pair = generateKeyPairSync("ed25519");
  const publicKey = pair.publicKey.export({ format: "der", type: "spki" }).toString("base64");
  const privateKey = pair.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
  return withPrivate ? { kid, publicKey, privateKey } : { kid, publicKey };
}

function signerOf(...entries: readonly object[]): Ed25519TicketSigner {
  return new Ed25519TicketSigner(parseFolieEventTicketKeys(JSON.stringify(entries)));
}

/** Change un caractère de la signature, au milieu : un octet faux. */
function tampered(token: string): string {
  const at = token.length - 10;
  const swapped = token[at] === "A" ? "B" : "A";
  return `${token.slice(0, at)}${swapped}${token.slice(at + 1)}`;
}

describe("le QR d'un billet, signé en Ed25519 (§ 5.4)", () => {
  const current = keyEntry("k2", true);

  it("un jeton signé se vérifie, et ne porte que le billet et la clé", () => {
    const signer = signerOf(current);
    const token = signer.sign("tk_01");
    expect(token.startsWith("k2.tk_01.")).toBe(true);
    expect(signer.verify(token)).toBe("tk_01");
  });

  it("un octet changé ne se vérifie plus", () => {
    const signer = signerOf(current);
    expect(signer.verify(tampered(signer.sign("tk_01")))).toBeNull();
    expect(signer.verify(signer.sign("tk_01").replace("tk_01", "tk_02"))).toBeNull();
  });

  it("une clé inconnue est refusée", () => {
    const stranger = signerOf(keyEntry("k9", true));
    expect(signerOf(current).verify(stranger.sign("tk_01"))).toBeNull();
  });

  it("changer de clé ne rend pas faux un billet déjà émis", () => {
    const old = keyEntry("k1", true);
    const issued = signerOf(old).sign("tk_01");
    const rotated = signerOf({ kid: old.kid, publicKey: old.publicKey }, current);
    expect(rotated.verify(issued)).toBe("tk_01");
    expect(rotated.sign("tk_01").startsWith("k2.")).toBe(true);
  });

  it("sans clés, chaque usage le dit", () => {
    const signer = new Ed25519TicketSigner(null);
    expect(() => signer.assertReady()).toThrow(TicketingKeysMissingError);
    expect(() => signer.sign("tk_01")).toThrow(TicketingKeysMissingError);
  });
});

describe("le lien d'accès, en HMAC (§ 5.2)", () => {
  const tokens = new HmacAccessTokens(randomBytes(32));
  const registration = { kind: "registration", id: "reg_01" } as const;

  it("ouvre l'inscription qu'il désigne, et rien d'autre", () => {
    const token = tokens.issue(registration);
    expect(token.startsWith("reg_01.")).toBe(true);
    expect(tokens.open(token)).toEqual(registration);
    expect(tokens.open(token.replace("reg_01", "reg_02"))).toBeNull();
    expect(tokens.open(tampered(token))).toBeNull();
    expect(tokens.open("pas-un-jeton")).toBeNull();
  });

  it("ouvre une commande et un billet offert, chacun pour son genre", () => {
    const purchase = { kind: "purchase", id: "pur_01" } as const;
    const offer = { kind: "offer", id: "off_01" } as const;
    expect(tokens.open(tokens.issue(purchase))).toEqual(purchase);
    expect(tokens.open(tokens.issue(offer))).toEqual(offer);
  });

  it("un jeton de commande ne s'ouvre pas comme une inscription du même identifiant", () => {
    const asPurchase = tokens.issue({ kind: "purchase", id: "reg_01" });
    const mac = asPurchase.slice(asPurchase.lastIndexOf(".") + 1);
    expect(tokens.open(`reg_01.${mac}`)).toBeNull();
    expect(tokens.open(asPurchase.replace("p-", "o-"))).toBeNull();
    expect(tokens.open(`p-.${mac}`)).toBeNull();
  });

  it("un jeton d'une autre clé ne s'ouvre pas", () => {
    const other = new HmacAccessTokens(randomBytes(32));
    expect(tokens.open(other.issue(registration))).toBeNull();
  });

  it("sans clé, chaque usage le dit", () => {
    expect(() => new HmacAccessTokens(null).open("reg_01.x")).toThrow(TicketingKeysMissingError);
  });
});
