import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import { Controller, Get, Param, Res, StreamableFile } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { GetAdminRetailReceiptPdfQuery } from "../application/queries/get-admin-retail-receipt-pdf.query.js";
import type { RetailReceiptPdf } from "../application/services/retail-receipt-documents.js";

/**
 * **Le reçu, depuis la fiche commande de l'équipe** — le même que celui du
 * client. Sous `b2b_orders` en lecture : le droit qui ouvre déjà la fiche et sa
 * confirmation. Sans vente enregistrée, le `404` dit pourquoi.
 */
@Controller("admin/orders/:orderId")
@AdminSurface("b2b_orders")
export class AdminOrderRetailReceiptController {
  constructor(private readonly queries: QueryBus) {}

  @Get("recu.pdf")
  async pdf(
    @Param("orderId") orderId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const pdf = await this.queries.execute<GetAdminRetailReceiptPdfQuery, RetailReceiptPdf>(
      new GetAdminRetailReceiptPdfQuery(orderId),
    );
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(pdf.fileName, "recu.pdf")),
    );
    return new StreamableFile(pdf.bytes);
  }
}
