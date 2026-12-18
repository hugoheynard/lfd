import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import type { NamedPayer } from "../entities/payer-billing-mode-history.js";
import type { PayerCardInvoicingChange } from "../entities/payer-card-invoicing-history.js";
import type { BillingCycle } from "../services/billing-cycle.js";
import { periodLabelOf } from "../services/invoicing-closures.js";
import { ACCOUNTING_FACTS } from "./accounting-facts.js";
import type { LegalEntitySubject } from "./legal-entity.events.js";

/**
 * La facture des paiements par carte d'un payeur a été programmée, ou posée
 * immédiatement (datée de la dernière clôture passée). Sujet : le payeur — sa
 * fiche le raconte ; l'entité est citée par son nom.
 */
export class PayerCardInvoicingChangedEvent implements JournaledEvent {
  constructor(
    readonly payer: NamedPayer,
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly change: PayerCardInvoicingChange,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.payerCardInvoicingChanged,
      subjectType: "company",
      subjectId: this.payer.id,
      occurredAt: this.at,
      payload: {
        subjectLabel: this.payer.name,
        legalEntity: { id: this.entity.id, name: this.entity.name },
        from: this.change.from,
        to: this.change.to,
        effectiveAt: this.change.effectiveAt.toISOString(),
        immediate: this.change.immediate,
        reason: this.change.reason ?? "",
      },
    };
  }
}

/**
 * Le changement programmé de la facture des paiements par carte d'un payeur
 * est annulé avant sa prise d'effet : `from` ne vaudra pas, `to` reste.
 */
export class PayerCardInvoicingCancelledEvent implements JournaledEvent {
  constructor(
    readonly payer: NamedPayer,
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly change: PayerCardInvoicingChange,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.payerCardInvoicingCancelled,
      subjectType: "company",
      subjectId: this.payer.id,
      occurredAt: this.at,
      payload: {
        subjectLabel: this.payer.name,
        legalEntity: { id: this.entity.id, name: this.entity.name },
        from: this.change.from,
        to: this.change.to,
        effectiveAt: this.change.effectiveAt.toISOString(),
      },
    };
  }
}

/**
 * **La facture regroupée d'un payeur n'est pas partie à sa clôture**
 * (`plan-facture-carte-regroupee.md`, § 8.3) : son refus en clair, rangé dans
 * `card_grouped_invoice_outcome`. Ses commandes reçoivent chacune leur
 * facture seule (§ 8.1). Le journal le garde ; la cloche sonne
 * (`RingCardGroupedInvoiceBlocked`). Jamais de montant : ce qui n'a pas été
 * facturé n'est pas une somme due.
 */
export class CardGroupedInvoiceBlockedEvent implements JournaledEvent {
  constructor(
    readonly payer: NamedPayer,
    readonly entity: LegalEntitySubject,
    /** La période DU PAYEUR. */
    readonly period: BillingCycle,
    readonly message: string,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.payerCardGroupedInvoiceBlocked,
      subjectType: "company",
      subjectId: this.payer.id,
      occurredAt: this.at,
      payload: {
        subjectLabel: this.payer.name,
        legalEntity: { id: this.entity.id, name: this.entity.name },
        periodClosesAt: this.period.closesAt.toISOString(),
        periodLabel: periodLabelOf(this.period),
        message: this.message,
      },
    };
  }
}
