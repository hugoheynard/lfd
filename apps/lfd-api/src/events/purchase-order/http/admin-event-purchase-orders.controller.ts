import {
  type EventPurchaseOrderIssued,
  type IssueEventPurchaseOrderPayload,
  issueEventPurchaseOrderPayloadSchema,
} from "@lfd/backoffice-contracts";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { CancelPurchaseOrderCommand } from "../application/commands/cancel-purchase-order.command.js";
import { IssuePurchaseOrderCommand } from "../application/commands/issue-purchase-order.command.js";
import type { PurchaseOrderFilePdf } from "../application/queries/get-purchase-order-pdf.handler.js";
import { GetPurchaseOrderPdfQuery } from "../application/queries/get-purchase-order-pdf.query.js";

const FALLBACK_DOWNLOAD_NAME = "bon-de-commande.pdf";

/**
 * **Les bons de commande d'un événement** — émettre, annuler, télécharger
 * (`documentation/evenements/plan-bons-de-commande.md`, § 4). La liste est servie
 * avec le détail de l'événement.
 */
@Controller("admin/events/:eventId")
@AdminSurface("events")
export class AdminEventPurchaseOrdersController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Une clé d'intention par émission : un double clic n'en émet qu'un. */
  @Post("orders/:orderId/purchase-orders")
  @HttpCode(HttpStatus.CREATED)
  async issue(
    @Param("eventId") eventId: string,
    @Param("orderId") orderId: string,
    @Body(new ZodBody(issueEventPurchaseOrderPayloadSchema))
    payload: IssueEventPurchaseOrderPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<EventPurchaseOrderIssued> {
    const id = await this.commands.execute<IssuePurchaseOrderCommand, string>(
      new IssuePurchaseOrderCommand(
        eventId,
        orderId,
        payload.supplierId,
        payload.expectedLinesRevision,
        staffUserId,
        intentKey,
      ),
    );
    return { id };
  }

  @Post("purchase-orders/:purchaseOrderId/cancel")
  @Idempotent("par nature : un bon déjà annulé garde son premier instant d'annulation")
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancel(
    @Param("eventId") eventId: string,
    @Param("purchaseOrderId") purchaseOrderId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<CancelPurchaseOrderCommand, void>(
      new CancelPurchaseOrderCommand(eventId, purchaseOrderId, staffUserId),
    );
  }

  /** `no-store` : une copie gardée montrerait une personne effacée, ou un bon annulé depuis. */
  @Get("purchase-orders/:purchaseOrderId/pdf")
  @Header("Cache-Control", "no-store")
  async pdf(
    @Param("eventId") eventId: string,
    @Param("purchaseOrderId") purchaseOrderId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const pdf = await this.queries.execute<GetPurchaseOrderPdfQuery, PurchaseOrderFilePdf>(
      new GetPurchaseOrderPdfQuery(eventId, purchaseOrderId),
    );
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(pdf.fileName, FALLBACK_DOWNLOAD_NAME)),
    );
    return new StreamableFile(pdf.bytes);
  }
}
