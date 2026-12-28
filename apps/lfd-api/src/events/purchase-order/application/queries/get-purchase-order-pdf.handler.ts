import type { Buffer } from "node:buffer";

import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { BrandLogoSource } from "../../../../platform/brand/brand-logo.source.js";
import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { PurchaseOrderNotFoundError } from "../../domain/errors/purchase-order-errors.js";
import { PurchaseOrderReader } from "../../domain/ports/purchase-order.reader.js";
import { purchaseOrderChanges } from "../../domain/services/purchase-order-changes.js";
import { renderPurchaseOrderPdf } from "../../domain/services/purchase-order-pdf.js";
import { purchaseOrderFileName } from "../../domain/value-objects/purchase-order-number.js";
import { GetPurchaseOrderPdfQuery } from "./get-purchase-order-pdf.query.js";

export interface PurchaseOrderFilePdf {
  readonly bytes: Buffer;
  readonly fileName: string;
}

/**
 * **Tire le papier d'un bon** de son contenu figé, à chaque demande : rien n'est
 * rangé, et une personne effacée n'y revient pas. 404 s'il n'est pas de cet événement.
 * Le logo est celui de notre atelier : le papier d'une autre entité n'en a pas.
 */
@QueryHandler(GetPurchaseOrderPdfQuery)
export class GetPurchaseOrderPdfHandler implements IQueryHandler<
  GetPurchaseOrderPdfQuery,
  PurchaseOrderFilePdf
> {
  constructor(
    private readonly orders: PurchaseOrderReader,
    private readonly staff: StaffAuthorDirectory,
    private readonly logo: BrandLogoSource,
  ) {}

  async execute(query: GetPurchaseOrderPdfQuery): Promise<PurchaseOrderFilePdf> {
    const found = await this.orders.find(query.eventId, query.purchaseOrderId);
    if (found === null) {
      throw new PurchaseOrderNotFoundError(query.purchaseOrderId);
    }
    const { order, previous, latestVersion, supplierKind } = found;
    const [authors, logo] = await Promise.all([
      this.staff.identify([order.issuedBy]),
      supplierKind === "workshop" ? this.logo.load() : null,
    ]);
    const bytes = await renderPurchaseOrderPdf({
      order,
      latestVersion,
      changes: previous === null ? null : purchaseOrderChanges(previous, order),
      issuedByName: authors.nameOf(order.issuedBy),
      logo,
    });
    return { bytes, fileName: purchaseOrderFileName(order) };
  }
}
