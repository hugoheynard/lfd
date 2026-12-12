import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { JournalFact, JournaledEvent } from "../../../../../platform/journal/journal-fact.js";
import type { ManualInvoiceArticleState } from "../entities/manual-invoice-article.js";

/** Le sujet des faits d'un article. */
const ARTICLE_SUBJECT = "manual_invoice_article";

/** L'article nommé, au moment du geste : `COFFRET — Coffret`. */
function labelOf(article: ManualInvoiceArticleState): string {
  return `${article.code} — ${article.label}`;
}

/**
 * **Un article de la facture libre est créé, ou modifié**
 * (`plan-facture-libre.md`, § 2.8) : les valeurs qu'il pré-remplit après le
 * geste. Les pièces déjà émises ne changent pas.
 */
abstract class ArticleValuesEvent implements JournaledEvent {
  protected abstract readonly type: JournalFactType;

  constructor(
    readonly article: ManualInvoiceArticleState,
    readonly activityName: string,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    const { article } = this;
    return {
      type: this.type,
      subjectType: ARTICLE_SUBJECT,
      subjectId: article.id,
      occurredAt: this.at,
      payload: {
        subjectLabel: labelOf(article),
        label: article.label,
        unitCode: article.unitCode,
        defaultUnitPriceMillicents: article.defaultUnitPriceMillicents,
        vatRatePercent: article.vatRatePercent,
        activity: { id: article.activityId, name: this.activityName },
      },
    };
  }
}

export class ManualInvoiceArticleCreatedEvent extends ArticleValuesEvent {
  protected readonly type = "manual_invoice_article.created";
}

export class ManualInvoiceArticleRevisedEvent extends ArticleValuesEvent {
  protected readonly type = "manual_invoice_article.revised";
}

/** **Un article est archivé, ou restauré** : retiré de la saisie, ou remis. */
abstract class ArticleShelfEvent implements JournaledEvent {
  protected abstract readonly type: JournalFactType;

  constructor(
    readonly article: ManualInvoiceArticleState,
    readonly at: Date,
  ) {}

  journalFact(): JournalFact {
    return {
      type: this.type,
      subjectType: ARTICLE_SUBJECT,
      subjectId: this.article.id,
      occurredAt: this.at,
      payload: { subjectLabel: labelOf(this.article) },
    };
  }
}

export class ManualInvoiceArticleArchivedEvent extends ArticleShelfEvent {
  protected readonly type = "manual_invoice_article.archived";
}

export class ManualInvoiceArticleRestoredEvent extends ArticleShelfEvent {
  protected readonly type = "manual_invoice_article.restored";
}
