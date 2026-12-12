import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { ManualInvoiceArticleRevisedEvent } from "../../domain/events/manual-invoice-article.events.js";
import { AccountingActivitiesReader } from "../../domain/ports/accounting-activity.repository.js";
import { ManualInvoiceArticleRepository } from "../../domain/ports/manual-invoice-article.repository.js";
import { existingActivity, existingArticle } from "../manual-invoice-article-support.js";
import { ReviseManualInvoiceArticleCommand } from "./revise-manual-invoice-article.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const REVISE_GESTURE = "accounting.manual-invoice-article.revise";

/**
 * **Modifie un article** (`plan-facture-libre.md`, § 2.8) : intitulé,
 * unité, prix par défaut, taux, activité. Le code, imprimé sur les pièces
 * déjà émises, ne change pas ; ces pièces non plus.
 *
 * @throws {ManualInvoiceArticleNotFoundError} @throws {ManualInvoiceActivityNotFoundError}
 * @throws {ManualInvoiceArticleArchivedError}
 * @throws {InvalidManualInvoicingReferenceError} une donnée mal formée, nommée.
 */
@CommandHandler(ReviseManualInvoiceArticleCommand)
export class ReviseManualInvoiceArticleHandler implements ICommandHandler<
  ReviseManualInvoiceArticleCommand,
  void
> {
  constructor(
    private readonly articles: ManualInvoiceArticleRepository,
    private readonly activities: AccountingActivitiesReader,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: ReviseManualInvoiceArticleCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: REVISE_GESTURE,
        subject: intentSubject("manual-invoice-article", command.articleId, command.payload),
      },
      NOTHING_TO_REPLAY,
      async (seal) => {
        const activity = await existingActivity(this.activities, command.payload.activityId);
        const at = this.clock.now();
        await this.uow.run(async () => {
          const article = await existingArticle(this.articles, command.articleId);
          article.revise(command.payload);
          await this.articles.save(article);
          await this.events.publishTraced(
            new ManualInvoiceArticleRevisedEvent(article.toState(), activity.name, at),
          );
          await seal();
        });
      },
    );
  }
}
