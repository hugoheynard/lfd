import { createHmac, timingSafeEqual } from "node:crypto";

import { TicketingKeysMissingError } from "../../keys/domain/key-errors.js";
import { OfferLinkTokens } from "../domain/offer-link-tokens.js";

/** Ce que cette clé dérivée signe, et rien d'autre. Le changer tue tous les liens donnés. */
const PURPOSE = "folie-event/offer-link/v1";
const SHAPE = /^([^.]+)\.([^.]+)$/u;

/** `<invitation>.<HMAC-SHA256>`, sous une clé tirée de `FOLIE_EVENT_ACCESS_KEY`. */
export class HmacOfferLinkTokens extends OfferLinkTokens {
  private readonly key: Buffer | null;

  constructor(accessKey: Buffer | null) {
    super();
    this.key =
      accessKey === null ? null : createHmac("sha256", accessKey).update(PURPOSE, "utf8").digest();
  }

  issue(linkId: string): string {
    return `${linkId}.${this.macOf(linkId)}`;
  }

  open(token: string): string | null {
    const [, linkId = "", mac = ""] = SHAPE.exec(token) ?? [];
    const given = Buffer.from(mac, "utf8");
    const expected = Buffer.from(this.macOf(linkId), "utf8");
    // Temps constant : la comparaison ne dit pas jusqu'où un faux jeton est juste.
    return given.length === expected.length && timingSafeEqual(given, expected) ? linkId : null;
  }

  private macOf(linkId: string): string {
    if (this.key === null) {
      throw new TicketingKeysMissingError();
    }
    return createHmac("sha256", this.key).update(linkId, "utf8").digest("base64url");
  }
}
