import { EventNotices, type EventNotice } from "../../../../programme/channels/index.js";

export { CurrentTerms } from "../../../../programme/channels/__tests__/current-terms.js";

/** Ce que la soirée impose à l'entrée, réglable par le test. */
export class EntryNotice extends EventNotices {
  notice: EventNotice = {
    minimumAge: null,
    entryConditions: null,
    partnerLogos: [],
    posterColor: null,
  };
  of(): Promise<EventNotice> {
    return Promise.resolve(this.notice);
  }
}
