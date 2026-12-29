import type { JournalFact, JournaledEvent } from "../../../../../platform/journal/journal-fact.js";
import type { ManualQuoteState } from "../entities/manual-quote.js";
import type { ManualNoticeSending } from "../value-objects/manual-invoice-settings.js";

/** Le sujet des faits d'un devis libre. */
const QUOTE_SUBJECT = "manual_quote";

/** Le fait d'un devis, sujet et date posés : `payload` dit le reste. */
function quoteFact(
  type: JournalFact["type"],
  quote: ManualQuoteState,
  at: Date,
  payload: Readonly<Record<string, unknown>>,
): JournalFact {
  return {
    type,
    subjectType: QUOTE_SUBJECT,
    subjectId: quote.id,
    occurredAt: at,
    payload: { subjectLabel: quote.number, ...payload },
  };
}

/**
 * **Un devis libre est créé en brouillon** (`plan-facture-libre.md`, § 2.6) :
 * saisi, ou dupliqué d'un autre (`duplicatedFrom`).
 */
export class ManualQuoteCreatedEvent implements JournaledEvent {
  constructor(
    readonly quote: ManualQuoteState,
    readonly entityName: string,
    readonly duplicatedFrom: { readonly id: string; readonly name: string } | null,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    const { quote } = this;
    return quoteFact("manual_quote.created", quote, this.at, {
      legalEntity: { id: quote.legalEntityId, name: this.entityName },
      buyerName: quote.buyerName,
      totalCents: quote.amounts.vat.totalCents,
      validUntil: quote.validUntil,
      duplicatedFrom: this.duplicatedFrom,
    });
  }
}

/** **Un brouillon de devis est modifié** : ses valeurs après le geste. */
export class ManualQuoteRevisedEvent implements JournaledEvent {
  constructor(
    readonly quote: ManualQuoteState,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    const { quote } = this;
    return quoteFact("manual_quote.revised", quote, this.at, {
      buyerName: quote.buyerName,
      totalCents: quote.amounts.vat.totalCents,
      validUntil: quote.validUntil,
    });
  }
}

/** **Un devis est envoyé** ; l'e-mail part tout de suite, ou attend « Envoyer le devis ». */
export class ManualQuoteSentEvent implements JournaledEvent {
  constructor(
    readonly quote: ManualQuoteState,
    readonly noticeSending: ManualNoticeSending,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    const { quote } = this;
    return quoteFact("manual_quote.sent", quote, this.at, {
      buyerName: quote.buyerName,
      totalCents: quote.amounts.vat.totalCents,
      validUntil: quote.validUntil,
      noticeSending: this.noticeSending,
    });
  }
}

/** **« Envoyer le devis »** : l'e-mail d'un devis en envoi manuel est demandé. */
export class ManualQuoteNoticeRequestedEvent implements JournaledEvent {
  constructor(
    readonly quote: ManualQuoteState,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    return quoteFact("manual_quote.notice_requested", this.quote, this.at, {});
  }
}

/** **Le client a refusé le devis**, et pourquoi. */
export class ManualQuoteDeclinedEvent implements JournaledEvent {
  constructor(
    readonly quote: ManualQuoteState,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    const { quote } = this;
    return quoteFact("manual_quote.declined", quote, this.at, {
      buyerName: quote.buyerName,
      reason: quote.declineReason ?? "",
    });
  }
}

/** **L'exemplaire signé est joint au devis**, ou remplacé. */
export class ManualQuoteSignedReceivedEvent implements JournaledEvent {
  constructor(
    readonly quote: ManualQuoteState,
    readonly fileName: string,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    const { quote } = this;
    return quoteFact("manual_quote.signed_received", quote, this.at, {
      buyerName: quote.buyerName,
      fileName: this.fileName,
    });
  }
}

/** **Le devis est facturé** : la facture libre émise à ses montants. */
export class ManualQuoteInvoicedEvent implements JournaledEvent {
  constructor(
    readonly quote: ManualQuoteState,
    readonly invoiceNumber: string,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    const { quote } = this;
    return quoteFact("manual_quote.invoiced", quote, this.at, {
      invoice: { id: quote.invoiceId ?? "", name: this.invoiceNumber },
      totalCents: quote.amounts.vat.totalCents,
    });
  }
}
