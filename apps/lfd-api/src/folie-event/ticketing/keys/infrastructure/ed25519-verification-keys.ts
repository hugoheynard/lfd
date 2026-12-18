import type { FolieEventTicketKeys } from "../../../../platform/config/folie-event-keys.js";
import { TicketingKeysMissingError } from "../domain/key-errors.js";
import {
  TicketVerificationKeys,
  type TicketVerificationKey,
} from "../domain/ticket-verification-keys.js";

/** Les parties publiques de `FOLIE_EVENT_TICKET_KEYS`, exportées en SPKI. */
export class Ed25519VerificationKeys extends TicketVerificationKeys {
  constructor(private readonly keys: FolieEventTicketKeys | null) {
    super();
  }

  publicKeys(): readonly TicketVerificationKey[] {
    if (this.keys === null) {
      throw new TicketingKeysMissingError();
    }
    return [...this.keys.publicKeys].map(([kid, key]) => ({
      kid,
      spki: key.export({ format: "der", type: "spki" }).toString("base64"),
    }));
  }
}
