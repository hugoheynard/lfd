import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { BrandLogoSource } from "../../../../platform/brand/brand-logo.source.js";
import { Clock } from "../../../../platform/time/clock.js";
import { purchaseOrderChanges } from "../../domain/services/purchase-order-changes.js";
import { renderPurchaseOrderPdf } from "../../domain/services/purchase-order-pdf.js";
import { purchaseOrderFileName } from "../../domain/value-objects/purchase-order-number.js";
import { specimenPurchaseOrders } from "../document-specimens/specimen-purchase-order.js";
import type { PurchaseOrderFilePdf } from "./get-purchase-order-pdf.handler.js";
import { GetPurchaseOrderSpecimenQuery } from "./get-purchase-order-specimen.query.js";

/** **Rend le bon d'exemple**, en version 2 : l'encadré des changements s'y voit. */
@QueryHandler(GetPurchaseOrderSpecimenQuery)
export class GetPurchaseOrderSpecimenHandler implements IQueryHandler<
  GetPurchaseOrderSpecimenQuery,
  PurchaseOrderFilePdf
> {
  constructor(
    private readonly clock: Clock,
    private readonly logo: BrandLogoSource,
  ) {}

  async execute(): Promise<PurchaseOrderFilePdf> {
    const { first, second } = specimenPurchaseOrders(this.clock.now());
    const bytes = await renderPurchaseOrderPdf({
      order: second,
      latestVersion: second.version,
      changes: purchaseOrderChanges(first, second),
      issuedByName: "EXEMPLE — Paul Martin",
      logo: await this.logo.load(),
    });
    return { bytes, fileName: `exemple-${purchaseOrderFileName(second)}` };
  }
}
