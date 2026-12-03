import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import { ISSUER_FACTS } from "../../../invoice/domain/events/invoicing-facts.js";

/** Le sujet des réglages de l'émetteur : la société, comme ses autres réglages. */
const ISSUER_SUBJECT = "legal_entity";

/** La société dont parle un fait : son id, et son nom au moment du fait. */
export interface IssuerSubject {
  readonly id: string;
  readonly name: string;
}

/**
 * Le préfixe de numéro des factures est posé — l'avant et l'après : « sous
 * quel préfixe numérotait-on, et qui l'a choisi » doit se lire seul (lot ZA).
 */
export class InvoicePrefixSetEvent implements JournaledEvent {
  constructor(
    readonly entity: IssuerSubject,
    readonly at: Date,
    readonly from: string | null,
    readonly to: string,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ISSUER_FACTS.invoicePrefixSet,
      subjectType: ISSUER_SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, from: this.from, to: this.to },
    };
  }
}

/**
 * L'échéance des factures au virement a changé. L'APRÈS au payload : « quelle
 * échéance portaient les factures de mars, et qui l'avait réglée » se lit seul.
 */
export class TransferDueDaysChangedEvent implements JournaledEvent {
  constructor(
    readonly entity: IssuerSubject,
    readonly at: Date,
    readonly days: number,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ISSUER_FACTS.transferDueDaysChanged,
      subjectType: ISSUER_SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, days: this.days },
    };
  }
}

/**
 * Les mentions de paiement de la facture ont changé. L'APRÈS au payload, nuls
 * compris (« à renseigner ») : c'est ce qui dira quelles mentions portaient
 * les factures émises de part et d'autre (plan `facture-emise.md`).
 */
export class InvoicePaymentTermsChangedEvent implements JournaledEvent {
  constructor(
    readonly entity: IssuerSubject,
    readonly at: Date,
    readonly terms: {
      readonly latePenaltyRateBasisPoints: number | null;
      readonly recoveryIndemnityCents: number | null;
      readonly earlyPaymentDiscount: string | null;
    },
  ) {}

  journalFact(): JournalFact {
    return {
      type: ISSUER_FACTS.invoicePaymentTermsChanged,
      subjectType: ISSUER_SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, ...this.terms },
    };
  }
}
