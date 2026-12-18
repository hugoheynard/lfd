import { sign, verify } from "node:crypto";

import type { FolieEventTicketKeys } from "../../../../platform/config/folie-event-keys.js";
import { TicketingKeysMissingError } from "../domain/key-errors.js";
import { TicketSigner } from "../domain/ticket-signer.js";

const SEPARATOR = ".";

/**
 * Le QR en Ed25519 : `<kid>.<billet>.<signature base64url de « kid.billet »>`.
 * Ed25519 est déterministe : signer deux fois le même billet sous la même clé
 * rend le même jeton, donc rien n'est à garder en base.
 */
export class Ed25519TicketSigner extends TicketSigner {
  constructor(private readonly keys: FolieEventTicketKeys | null) {
    super();
  }

  assertReady(): void {
    this.requireKeys();
  }

  sign(ticketId: string): string {
    const { signingKid, privateKey } = this.requireKeys();
    const payload = `${signingKid}${SEPARATOR}${ticketId}`;
    const signature = sign(null, Buffer.from(payload, "utf8"), privateKey);
    return `${payload}${SEPARATOR}${signature.toString("base64url")}`;
  }

  verify(token: string): string | null {
    const { publicKeys } = this.requireKeys();
    const parts = token.split(SEPARATOR);
    const [kid, ticketId, signature] = parts;
    if (parts.length !== 3 || kid === undefined || ticketId === undefined || !signature) {
      return null;
    }
    const key = publicKeys.get(kid);
    if (key === undefined || ticketId === "") {
      return null;
    }
    const payload = Buffer.from(`${kid}${SEPARATOR}${ticketId}`, "utf8");
    return verify(null, payload, key, Buffer.from(signature, "base64url")) ? ticketId : null;
  }

  private requireKeys(): FolieEventTicketKeys {
    if (this.keys === null) {
      throw new TicketingKeysMissingError();
    }
    return this.keys;
  }
}
