import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";

/** Le sujet d'un fait : l'offre, et le nom de l'article offert à cet instant. */
interface Subject {
  readonly id: string;
  readonly label: string;
}

/** **Les gestes de l'équipe sur une offre cadeau** — un fait par geste. */
abstract class GiftOfferFact implements JournaledEvent {
  protected constructor(
    readonly offer: Subject,
    private readonly type: JournalFact["type"],
    private readonly details: Readonly<Record<string, unknown>> = {},
  ) {}

  journalFact(): JournalFact {
    return {
      type: this.type,
      subjectType: "order_gift_offer",
      subjectId: this.offer.id,
      payload: { subjectLabel: this.offer.label, ...this.details },
    };
  }
}

export class GiftOfferCreatedEvent extends GiftOfferFact {
  constructor(offer: Subject, terms: Readonly<Record<string, unknown>>) {
    super(offer, "order_gift_offer.created", terms);
  }
}

/** Le diff seul, dates en texte. */
export class GiftOfferEditedEvent extends GiftOfferFact {
  constructor(offer: Subject, changes: Readonly<Record<string, unknown>>) {
    super(offer, "order_gift_offer.edited", { changes });
  }
}

export class GiftOfferPausedEvent extends GiftOfferFact {
  constructor(offer: Subject) {
    super(offer, "order_gift_offer.paused");
  }
}

export class GiftOfferResumedEvent extends GiftOfferFact {
  constructor(offer: Subject) {
    super(offer, "order_gift_offer.resumed");
  }
}

export class GiftOfferArchivedEvent extends GiftOfferFact {
  constructor(offer: Subject) {
    super(offer, "order_gift_offer.archived");
  }
}
