import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import { Controller, Get, Param, Res, StreamableFile } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { CurrentUser } from "../../../../platform/auth/current-user.decorator.js";
import type { Principal } from "../../../../platform/auth/principal.js";
import { GetMyRetailReceiptPdfQuery } from "../application/queries/get-my-retail-receipt-pdf.query.js";
import type { RetailReceiptPdf } from "../application/services/retail-receipt-documents.js";

/**
 * **Le reçu, dans l'espace du client** : celui de la commande qu'il a passée.
 * Hors de ce cas, un seul `404`. Un invité n'a pas d'espace, donc pas de route.
 */
@Controller("orders")
export class MyRetailReceiptController {
  constructor(private readonly queries: QueryBus) {}

  @Get(":orderId/recu.pdf")
  async pdf(
    @CurrentUser() user: Principal,
    @Param("orderId") orderId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const pdf = await this.queries.execute<GetMyRetailReceiptPdfQuery, RetailReceiptPdf>(
      new GetMyRetailReceiptPdfQuery(user.userId, orderId),
    );
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(pdf.fileName, "recu.pdf")),
    );
    return new StreamableFile(pdf.bytes);
  }
}
