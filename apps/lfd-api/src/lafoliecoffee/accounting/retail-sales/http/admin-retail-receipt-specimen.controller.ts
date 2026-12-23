import { contentDispositionInline, sanitiseFileName } from "@lfd/storage";
import { Controller, Get, Res, StreamableFile } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { GetRetailReceiptSpecimenQuery } from "../application/queries/get-retail-receipt-specimen.query.js";
import type { RetailReceiptPdf } from "../application/services/retail-receipt-documents.js";

/** Le reçu d'EXEMPLE de la planche des documents, sous le droit de la planche. */
@Controller("admin/document-specimens")
@AdminSurface("b2b_accounting")
export class AdminRetailReceiptSpecimenController {
  constructor(private readonly queries: QueryBus) {}

  @Get("retail-receipt.pdf")
  async pdf(@Res({ passthrough: true }) response: Response): Promise<StreamableFile> {
    const pdf = await this.queries.execute<GetRetailReceiptSpecimenQuery, RetailReceiptPdf>(
      new GetRetailReceiptSpecimenQuery(),
    );
    response.setHeader("Content-Type", "application/pdf");
    response.setHeader(
      "Content-Disposition",
      contentDispositionInline(sanitiseFileName(pdf.fileName, "recu.pdf")),
    );
    return new StreamableFile(pdf.bytes);
  }
}
