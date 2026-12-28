import type { TicketingKeyRing } from "../ticketing-key-ring.js";

/** **Les clés telles qu'elles sont rangées**, pour l'équipe : sans verrou, sans secret ni partie publique. */
export abstract class TicketingKeyRingsReader {
  /** Un anneau par usage, même vide : le QR, puis les liens. */
  abstract all(): Promise<readonly TicketingKeyRing[]>;
}
