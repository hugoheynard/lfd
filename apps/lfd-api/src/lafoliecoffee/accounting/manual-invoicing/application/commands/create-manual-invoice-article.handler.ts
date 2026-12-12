import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  CREATED_ID_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { ManualInvoiceArticle } from "../../domain/entities/manual-invoice-article.js";
import { ManualInvoiceArticleCreatedEvent } from "../../domain/events/manual-invoice-article.events.js";
import { AccountingActivitiesReader } from "../../domain/ports/accounting-activity.repository.js";
import { ManualInvoiceArticleRepository } from "../../domain/ports/manual-invoice-article.repository.js";
import { existingActivity } from "../manual-invoice-article-support.js";
import { CreateManualInvoiceArticleCommand } from "./create-manual-invoice-article.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const CREATE_GESTURE = "accounting.manual-invoice-article.create";

/**
 * **Crée un article de la facture libre** (`plan-facture-libre.md`, § 2.8) :
 * un bien, son code, ce qu'il pré-remplit, et son activité.
 *
 * @throws {ManualInvoiceActivityNotFoundError}
 * @throws {InvalidManualInvoicingReferenceError} une donnée mal formée, nommée.
 * @throws {ManualInvoiceArticleCodeTakenError}
 */
@CommandHandler(CreateManualInvoiceArticleCommand)
export class CreateManualInvoiceArticleHandler implements ICommandHandler<
  CreateManualInvoiceArticleCommand,
  string
> {
  constructor(
    private readonly articles: ManualInvoiceArticleRepository,
    private readonly activities: AccountingActivitiesReader,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  execute(command: CreateManualInvoiceArticleCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: CREATE_GESTURE,
        subject: intentSubject("manual-invoice-article", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.create(command, seal),
    );
  }

  private async create(
    command: CreateManualInvoiceArticleCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const activity = await existingActivity(this.activities, command.payload.activityId);
    const at = this.clock.now();
    const article = ManualInvoiceArticle.create({
      id: this.ids.next(),
      ...command.payload,
      createdAt: at,
      createdByStaffId: command.staffId,
    });
    await this.uow.run(async () => {
      await this.articles.save(article);
      await this.events.publishTraced(
        new ManualInvoiceArticleCreatedEvent(article.toState(), activity.name, at),
      );
      await seal(article.id);
    });
    return article.id;
  }
}
