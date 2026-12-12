import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { ManualInvoiceArticleArchivedEvent } from "../../domain/events/manual-invoice-article.events.js";
import { ManualInvoiceArticleRepository } from "../../domain/ports/manual-invoice-article.repository.js";
import { existingArticle } from "../manual-invoice-article-support.js";
import { ArchiveManualInvoiceArticleCommand } from "./archive-manual-invoice-article.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const ARCHIVE_GESTURE = "accounting.manual-invoice-article.archive";

/**
 * **Archive un article** (`plan-facture-libre.md`, § 2.8) : il ne se
 * supprime pas, il n'est plus proposé ; les pièces qui le citent ne
 * changent pas.
 *
 * @throws {ManualInvoiceArticleNotFoundError} @throws {ManualInvoiceArticleAlreadyArchivedError}
 */
@CommandHandler(ArchiveManualInvoiceArticleCommand)
export class ArchiveManualInvoiceArticleHandler implements ICommandHandler<
  ArchiveManualInvoiceArticleCommand,
  void
> {
  constructor(
    private readonly articles: ManualInvoiceArticleRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: ArchiveManualInvoiceArticleCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: ARCHIVE_GESTURE,
        subject: intentSubject("manual-invoice-article", command.articleId),
      },
      NOTHING_TO_REPLAY,
      async (seal) => {
        const at = this.clock.now();
        await this.uow.run(async () => {
          const article = await existingArticle(this.articles, command.articleId);
          article.archive(at);
          await this.articles.save(article);
          await this.events.publishTraced(
            new ManualInvoiceArticleArchivedEvent(article.toState(), at),
          );
          await seal();
        });
      },
    );
  }
}
