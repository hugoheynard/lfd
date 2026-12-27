import { Injectable } from "@nestjs/common";

import {
  TicketVerificationKeys,
  type TicketVerificationKey,
} from "../domain/ticket-verification-keys.js";
import { TicketQrKeys } from "./key-material.js";
import { spkiOf } from "./sealed-ticketing-key.js";

/** Les parties publiques du trousseau, exportées en SPKI. */
@Injectable()
export class Ed25519VerificationKeys extends TicketVerificationKeys {
  constructor(private readonly keys: TicketQrKeys) {
    super();
  }

  publicKeys(): readonly TicketVerificationKey[] {
    return [...this.keys.verifyingQrKeys()].map(([kid, key]) => ({ kid, spki: spkiOf(key) }));
  }

  withdrawnKids(): readonly string[] {
    return this.keys.withdrawnQrKids();
  }
}
