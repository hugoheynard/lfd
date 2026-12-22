import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { BrandLogoSource } from "../../../../../platform/brand/brand-logo.source.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { renderRetailReceiptPdf } from "../../domain/services/retail-receipt-pdf.js";
import { specimenRetailReceipt } from "../document-specimens/specimen-retail-receipt.js";
import type { RetailReceiptPdf } from "../services/retail-receipt-documents.js";
import { GetRetailReceiptSpecimenQuery } from "./get-retail-receipt-specimen.query.js";

/** Rend le reçu d'exemple par le rendu même des vrais reçus. */
@QueryHandler(GetRetailReceiptSpecimenQuery)
export class GetRetailReceiptSpecimenHandler implements IQueryHandler<
  GetRetailReceiptSpecimenQuery,
  RetailReceiptPdf
> {
  constructor(
    private readonly clock: Clock,
    private readonly logo: BrandLogoSource,
  ) {}

  async execute(): Promise<RetailReceiptPdf> {
    const bytes = await renderRetailReceiptPdf(specimenRetailReceipt(this.clock.now()), {
      logo: await this.logo.load(),
    });
    return { bytes, fileName: "exemple-recu.pdf" };
  }
}
