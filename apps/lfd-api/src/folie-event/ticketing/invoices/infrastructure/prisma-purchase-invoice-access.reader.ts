import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  PurchaseInvoiceAccessReader,
  type PurchaseInvoiceAccess,
} from "../domain/ports/purchase-invoice-access.reader.js";

/**
 * Lue par le jeton d'une commande, qui ne porte pas sa société : le mur
 * n'a pas de sens ici, le jeton signé EST l'accès (comme « mes billets »).
 */
@Injectable()
export class PrismaPurchaseInvoiceAccessReader extends PurchaseInvoiceAccessReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofPurchase(purchaseId: string): Promise<PurchaseInvoiceAccess | null> {
    const found = await this.prisma.folieEventPurchaseInvoice.findUnique({
      where: { purchaseId },
      select: { invoiceId: true, legalEntityId: true },
    });
    return found;
  }
}
