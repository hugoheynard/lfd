import { createHmac, timingSafeEqual } from "node:crypto";

import { GuestLinkTokens, type GuestLink } from "../domain/guest-link-tokens.js";
import { TicketingKeysMissingError } from "../domain/key-errors.js";

/** Ce que cette clé dérivée signe, et rien d'autre. Le changer tue tous les liens envoyés. */
const PURPOSE = "folie-event/guest-link/v1";
const SHAPE = /^([^.]+)\.(\d{1,9})\.([^.]+)$/u;

/** `<billet>.<numéro>.<HMAC-SHA256>`, sous une clé tirée de `FOLIE_EVENT_ACCESS_KEY`. */
export class HmacGuestLinkTokens extends GuestLinkTokens {
  private readonly key: Buffer | null;

  constructor(accessKey: Buffer | null) {
    super();
    this.key =
      accessKey === null ? null : createHmac("sha256", accessKey).update(PURPOSE, "utf8").digest();
  }

  issue(link: GuestLink): string {
    return `${bodyOf(link)}.${this.macOf(link)}`;
  }

  open(token: string): GuestLink | null {
    const [, ticketId, rev, mac] = SHAPE.exec(token) ?? [];
    const link = { ticketId: ticketId ?? "", rev: Number(rev ?? "0") };
    const given = Buffer.from(mac ?? "", "utf8");
    const expected = Buffer.from(this.macOf(link), "utf8");
    // Temps constant : la comparaison ne dit pas jusqu'où un faux jeton est juste.
    return given.length === expected.length && timingSafeEqual(given, expected) ? link : null;
  }

  private macOf(link: GuestLink): string {
    if (this.key === null) {
      throw new TicketingKeysMissingError();
    }
    return createHmac("sha256", this.key).update(bodyOf(link), "utf8").digest("base64url");
  }
}

function bodyOf({ ticketId, rev }: GuestLink): string {
  return `${ticketId}.${String(rev)}`;
}
