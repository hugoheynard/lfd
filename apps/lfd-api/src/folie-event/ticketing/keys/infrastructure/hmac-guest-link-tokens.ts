import { Injectable } from "@nestjs/common";

import { GuestLinkTokens, type GuestLink } from "../domain/guest-link-tokens.js";
import { AccessLinkKeys } from "./key-material.js";
import { derivedKey, macOf, sameMac } from "./link-mac.js";

/** Ce que cette clé dérivée signe, et rien d'autre. Le changer tue tous les liens envoyés. */
const PURPOSE = "folie-event/guest-link/v1";
const SHAPE = /^([^.]+)\.(\d{1,9})\.([^.]+)$/u;

/** `<billet>.<numéro>.<HMAC-SHA256>`, sous une clé tirée de celle des liens. */
@Injectable()
export class HmacGuestLinkTokens extends GuestLinkTokens {
  constructor(private readonly keys: AccessLinkKeys) {
    super();
  }

  issue(link: GuestLink): string {
    return `${bodyOf(link)}.${signatureOf(this.keys.signingLinkKey(), link)}`;
  }

  open(token: string): GuestLink | null {
    const keys = this.keys.openingLinkKeys();
    const [, ticketId = "", rev = "0", mac = ""] = SHAPE.exec(token) ?? [];
    const link = { ticketId, rev: Number(rev) };
    return keys.some((key) => sameMac(mac, signatureOf(key, link))) ? link : null;
  }
}

function signatureOf(key: Buffer, link: GuestLink): string {
  return macOf(derivedKey(key, PURPOSE), bodyOf(link));
}

function bodyOf({ ticketId, rev }: GuestLink): string {
  return `${ticketId}.${String(rev)}`;
}
