import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import type { SepaScheme } from "../value-objects/sepa-scheme.js";
import { ACCOUNTING_FACTS } from "./accounting-facts.js";

/** Le sujet, écrit une fois : tous ces faits parlent de la même chose. */
const SUBJECT = "legal_entity";

/**
 * L'entité dont parle un fait : son id, et son nom **au moment du fait**
 * (`subjectLabel`, lot B du plan des phrases, 2026-09-19) — une raison sociale
 * corrigée depuis se lit sous l'ancienne sur les lignes d'avant.
 */
export interface LegalEntitySubject {
  readonly id: string;
  readonly name: string;
}

/** Le délai annoncé au débiteur a été renégocié avec la banque. */
export class PreNotificationChangedEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly days: number,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.preNotificationChanged,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, days: this.days },
    };
  }
}

/**
 * Le schéma des mandats à venir a basculé.
 *
 * **L'avant ET l'après** au payload, contrairement à la correction d'identité :
 * un mandat déjà émis a figé son schéma, mais c'est ce fait seul qui dit sous
 * quel régime l'entité frappait le jour où tel brouillon a été rendu caduc — et
 * la bascule inverse, six mois plus tard, ne se lit qu'en voyant d'où l'on
 * repartait. L'acteur est posé par le journal, depuis le contexte de requête.
 */
export class MandateSchemeChangedEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly from: SepaScheme,
    readonly to: SepaScheme,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.mandateSchemeChanged,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, from: this.from, to: this.to },
    };
  }
}

/**
 * Le calendrier de prélèvement a changé : délai de constitution, échéance N,
 * date limite de dépôt. L'APRÈS au payload — c'est ce qui date les lots
 * constitués de part et d'autre, chacun ayant figé son échéance.
 */
export class CollectionScheduleChangedEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly schedule: {
      readonly delayHours: number;
      readonly daysAfterClosure: number | null;
      readonly depositCutoffBusinessDays: number | null;
      readonly depositCutoffTime: string | null;
    },
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.collectionScheduleChanged,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, ...this.schedule },
    };
  }
}

/**
 * Les plafonds de la banque pour un schéma ont été réglés (PL1,
 * `plan-plafonds-de-la-banque.md`). Le schéma et l'APRÈS au payload, nuls
 * compris (« non renseigné ») : c'est ce qui dira sous quels plafonds tel lot
 * a été lu.
 */
export class BankCollectionLimitsSetEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly scheme: SepaScheme,
    readonly limits: {
      readonly perDebitCents: number | null;
      readonly perRemittanceCents: number | null;
      readonly monthlyCents: number | null;
    },
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.bankCollectionLimitsSet,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, scheme: this.scheme, ...this.limits },
    };
  }
}

/**
 * La constitution automatique est activée, ou désactivée. Un fait DISTINCT du
 * calendrier (plan `prelevement-automatique.md`, § 3) : c'est le geste
 * qui fait partir des lots et des avis sans qu'un humain clique, et la
 * question « depuis quand ? » doit se lire sans fouiller les réglages.
 */
export class AutoCollectionChangedEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly enabled: boolean,
  ) {}

  journalFact(): JournalFact {
    return {
      type: this.enabled
        ? ACCOUNTING_FACTS.autoCollectionEnabled
        : ACCOUNTING_FACTS.autoCollectionDisabled,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name },
    };
  }
}

/**
 * Les mentions de paiement de la facture ont changé. L'APRÈS au payload, nuls
 * compris (« à renseigner ») : c'est ce qui dira quelles mentions portaient
 * les factures émises de part et d'autre (plan `facture-emise.md`).
 */
/**
 * Le préfixe de numéro des factures est posé — l'avant et l'après : « sous
 * quel préfixe numérotait-on, et qui l'a choisi » doit se lire seul (lot ZA).
 */
export class InvoicePrefixSetEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly from: string | null,
    readonly to: string,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.invoicePrefixSet,
      subjectType: SUBJECT,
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
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly days: number,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.transferDueDaysChanged,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, days: this.days },
    };
  }
}

export class InvoicePaymentTermsChangedEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly terms: {
      readonly latePenaltyRateBasisPoints: number | null;
      readonly recoveryIndemnityCents: number | null;
      readonly earlyPaymentDiscount: string | null;
    },
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNTING_FACTS.invoicePaymentTermsChanged,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, ...this.terms },
    };
  }
}
