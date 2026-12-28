import type { EventMessageSnapshot } from "../event-message.js";

export interface SentMessage extends EventMessageSnapshot {
  readonly requested: number;
}

export abstract class SentMessagesReader {
  /** Du plus récent au plus ancien. */
  abstract of(eventId: string, legalEntityId: string): Promise<readonly SentMessage[]>;
}
