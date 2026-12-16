import {
  type ManualInvoicingCreatedView,
  createManualInvoiceArticlePayloadSchema,
  manualInvoiceArticlesQuerySchema,
  reviseManualInvoiceArticlePayloadSchema,
  type CreateManualInvoiceArticlePayload,
  type ManualInvoiceArticlesQuery,
  type ManualInvoiceArticlesView,
  type ReviseManualInvoiceArticlePayload,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ArchiveManualInvoiceArticleCommand } from "../application/commands/archive-manual-invoice-article.command.js";
import { CreateManualInvoiceArticleCommand } from "../application/commands/create-manual-invoice-article.command.js";
import { RestoreManualInvoiceArticleCommand } from "../application/commands/restore-manual-invoice-article.command.js";
import { ReviseManualInvoiceArticleCommand } from "../application/commands/revise-manual-invoice-article.command.js";
import { ListManualInvoiceArticlesQuery } from "../application/queries/list-manual-invoice-articles.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/** Surface **staff** des articles de la facture libre (`plan-facture-libre.md`, § 2.8). */
@Controller("admin/accounting/manual-invoice-articles")
@AdminSurface("manual_invoices")
export class AdminManualInvoiceArticlesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les articles par code ; `archived=true` : les archivés aussi. */
  @Get()
  @AgentRead("Les articles proposés dans une facture libre")
  list(
    @Query(new ZodQuery(manualInvoiceArticlesQuerySchema)) query: ManualInvoiceArticlesQuery,
  ): Promise<ManualInvoiceArticlesView> {
    return this.queries.execute<ListManualInvoiceArticlesQuery, ManualInvoiceArticlesView>(
      new ListManualInvoiceArticlesQuery(query.archived === "true"),
    );
  }

  /** Crée un article et rend son identifiant. `409` : code déjà pris, archivés compris. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodBody(createManualInvoiceArticlePayloadSchema))
    payload: CreateManualInvoiceArticlePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<ManualInvoicingCreatedView> {
    const id = await this.commands.execute<CreateManualInvoiceArticleCommand, string>(
      new CreateManualInvoiceArticleCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }

  /** Modifie un article ; son code ne change pas. `409` : archivé, à restaurer d'abord. */
  @Put(":articleId")
  @HttpCode(HttpStatus.NO_CONTENT)
  async revise(
    @Param("articleId") articleId: string,
    @Body(new ZodBody(reviseManualInvoiceArticlePayloadSchema))
    payload: ReviseManualInvoiceArticlePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ReviseManualInvoiceArticleCommand, void>(
      new ReviseManualInvoiceArticleCommand(articleId, payload, staffUserId, intentKey),
    );
  }

  /** Retire l'article de la saisie. `409` : déjà archivé. */
  @Post(":articleId/archive")
  @HttpCode(HttpStatus.NO_CONTENT)
  async archive(
    @Param("articleId") articleId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ArchiveManualInvoiceArticleCommand, void>(
      new ArchiveManualInvoiceArticleCommand(articleId, staffUserId, intentKey),
    );
  }

  /** Remet un article archivé à la saisie. `409` : il n'était pas archivé. */
  @Post(":articleId/restore")
  @HttpCode(HttpStatus.NO_CONTENT)
  async restore(
    @Param("articleId") articleId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RestoreManualInvoiceArticleCommand, void>(
      new RestoreManualInvoiceArticleCommand(articleId, staffUserId, intentKey),
    );
  }
}
