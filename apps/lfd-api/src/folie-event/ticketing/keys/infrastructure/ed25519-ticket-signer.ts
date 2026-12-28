import { Injectable } from "@nestjs/common";

import { TicketSigner } from "../domain/ticket-signer.js";
import { signQr, verifiedTicket } from "./ed25519-qr.js";
import { TicketQrKeys } from "./key-material.js";

/**
 * Le QR en Ed25519. Déterministe : signer deux fois le même billet sous la même
 * clé rend le même jeton, donc rien n'est à garder en base.
 */
@Injectable()
export class Ed25519TicketSigner extends TicketSigner {
  constructor(private readonly keys: TicketQrKeys) {
    super();
  }

  assertReady(): void {
    this.keys.signingQrKey();
  }

  sign(ticketId: string): string {
    const { kid, privateKey } = this.keys.signingQrKey();
    return signQr(kid, privateKey, ticketId);
  }

  verify(token: string): string | null {
    return verifiedTicket(token, this.keys.verifyingQrKeys());
  }
}
