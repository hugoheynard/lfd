import { contentDispositionInline, sanitiseFileName } from "@lfd/storage";
import { Controller, Get, Res, StreamableFile } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import type { PurchaseOrderFilePdf } from "../application/queries/get-purchase-order-pdf.handler.js";
import { GetPurchaseOrderSpecimenQuery } from "../application/queries/get-purchase-order-specimen.query.js";

/**
 * **Le bon de commande d'EXEMPLE** — la planche des documents
 * (`documentation/comptabilite/planche-des-documents.md`), sous `b2b_accounting`
 * en lecture comme ses voisins.
 */
@Controller("admin/document-specimens")
@AdminSurface("b2b_accounting")
export class AdminEventPurchaseOrderSpecimenController {
  constructor(private readonly queries: QueryBus) {}

  @Get("event-purchase-order.pdf")
  async purchaseOrder(@Res({ passthrough: true }) response: Response): Promise<StreamableFile> {
    const pdf = await this.queries.execute<GetPurchaseOrderSpecimenQuery, PurchaseOrderFilePdf>(
      new GetPurchaseOrderSpecimenQuery(),
    );
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionInline(sanitiseFileName(pdf.fileName, "exemple-bon-de-commande.pdf")),
    );
    return new StreamableFile(pdf.bytes);
  }
}
