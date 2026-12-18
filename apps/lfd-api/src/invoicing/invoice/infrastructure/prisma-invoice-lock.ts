import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { currentTransaction } from "../../../platform/database/transaction.store.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import { InvoiceLock } from "../domain/ports/invoice-lock.js";

/**
 * Le verrou d'une facture a été demandé hors d'une unité de travail — une
 * faute de câblage : en autocommit, le `FOR UPDATE` est relâché à la fin de
 * sa propre instruction, et l'écriture qui suit ne serait plus protégée.
 */
export class InvoiceLockOutsideTransactionError extends TechnicalError {
  constructor() {
    super(
      "invoicing.invoice.lock_outside_transaction",
      "Le verrou d'une facture exige une transaction ouverte : l'appeler sous UnitOfWork.run.",
    );
  }
}

/**
 * Le `FOR UPDATE` de la ligne `invoice`. Il ne fige rien de plus que ce que
 * le déclencheur `invoice_immutable` fige déjà : il ordonne l'encaissement
 * par carte et l'émission d'un avoir sur la même facture.
 */
@Injectable()
export class PrismaInvoiceLock extends InvoiceLock {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lock(invoiceId: string): Promise<boolean> {
    if (currentTransaction() === undefined) {
      throw new InvoiceLockOutsideTransactionError();
    }
    const rows = await this.prisma.$queryRaw<readonly { readonly id: string }[]>`
      SELECT "id" FROM "public"."invoice" WHERE "id" = ${invoiceId} FOR UPDATE`;
    return rows.length > 0;
  }
}
