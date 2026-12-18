import { createHmac, timingSafeEqual } from "node:crypto";

import { AccessTokens } from "../domain/access-tokens.js";
import { TicketingKeysMissingError } from "../domain/key-errors.js";

const SEPARATOR = ".";

/**
 * Le lien d'accès en HMAC-SHA256, sous `FOLIE_EVENT_ACCESS_KEY`. Construit par
 * une fabrique du module à partir d'`AppConfig` : `null`, chaque usage lève
 * {@link TicketingKeysMissingError}.
 */
export class HmacAccessTokens extends AccessTokens {
  constructor(private readonly key: Buffer | null) {
    super();
  }

  assertReady(): void {
    this.requireKey();
  }

  issue(registrationId: string): string {
    return `${registrationId}${SEPARATOR}${this.mac(registrationId)}`;
  }

  open(token: string): string | null {
    const key = this.requireKey();
    const cut = token.lastIndexOf(SEPARATOR);
    if (cut <= 0) {
      return null;
    }
    const registrationId = token.slice(0, cut);
    const given = Buffer.from(token.slice(cut + 1), "utf8");
    const expected = Buffer.from(macOf(key, registrationId), "utf8");
    // Temps constant : la comparaison ne dit pas jusqu'où un faux jeton est juste.
    return given.length === expected.length && timingSafeEqual(given, expected)
      ? registrationId
      : null;
  }

  private mac(registrationId: string): string {
    return macOf(this.requireKey(), registrationId);
  }

  private requireKey(): Buffer {
    if (this.key === null) {
      throw new TicketingKeysMissingError();
    }
    return this.key;
  }
}

function macOf(key: Buffer, registrationId: string): string {
  return createHmac("sha256", key).update(registrationId, "utf8").digest("base64url");
}
