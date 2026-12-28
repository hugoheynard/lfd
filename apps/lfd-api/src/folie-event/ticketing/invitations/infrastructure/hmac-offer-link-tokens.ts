import { Injectable } from "@nestjs/common";

import { AccessLinkKeys } from "../../keys/infrastructure/key-material.js";
import { derivedKey, macOf, sameMac } from "../../keys/infrastructure/link-mac.js";
import { OfferLinkTokens } from "../domain/offer-link-tokens.js";

/** Ce que cette clé dérivée signe, et rien d'autre. Le changer tue tous les liens donnés. */
const PURPOSE = "folie-event/offer-link/v1";
const SHAPE = /^([^.]+)\.([^.]+)$/u;

/** `<invitation>.<HMAC-SHA256>`, sous une clé tirée de celle des liens. */
@Injectable()
export class HmacOfferLinkTokens extends OfferLinkTokens {
  constructor(private readonly keys: AccessLinkKeys) {
    super();
  }

  issue(linkId: string): string {
    return `${linkId}.${signatureOf(this.keys.signingLinkKey(), linkId)}`;
  }

  open(token: string): string | null {
    const keys = this.keys.openingLinkKeys();
    const [, linkId = "", mac = ""] = SHAPE.exec(token) ?? [];
    return keys.some((key) => sameMac(mac, signatureOf(key, linkId))) ? linkId : null;
  }
}

function signatureOf(key: Buffer, linkId: string): string {
  return macOf(derivedKey(key, PURPOSE), linkId);
}
