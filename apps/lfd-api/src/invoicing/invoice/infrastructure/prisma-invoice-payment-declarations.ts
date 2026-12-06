import type { InvoicePaymentDeclarationState } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  InvoicePaymentDeclarationLog,
  InvoicePaymentDeclarationsReader,
  type InvoicePaymentDeclaration,
} from "../domain/ports/invoice-payment-declarations.js";

/** Écrit dans la transaction courante quand il y en a une. */
@Injectable()
export class PrismaInvoicePaymentDeclarationLog extends InvoicePaymentDeclarationLog {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async record(declaration: InvoicePaymentDeclaration): Promise<void> {
    await this.prisma.invoicePaymentDeclaration.create({
      data: {
        id: declaration.id,
        invoiceId: declaration.invoiceId,
        state: declaration.state,
        declaredByStaffId: declaration.staffId,
        declaredAt: declaration.at,
      },
    });
  }
}

/** Le CHECK `invoice_payment_declaration_state_known` n'admet que ces deux valeurs. */
const stateOf = (state: string): InvoicePaymentDeclarationState =>
  state === "unpaid" ? "unpaid" : "paid";

/** Une requête pour toutes les pièces d'une vue. */
@Injectable()
export class PrismaInvoicePaymentDeclarationsReader extends InvoicePaymentDeclarationsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofInvoices(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly Omit<InvoicePaymentDeclaration, "id" | "invoiceId">[]>> {
    const rows = await this.prisma.invoicePaymentDeclaration.findMany({
      where: { invoiceId: { in: [...invoiceIds] } },
      select: { invoiceId: true, state: true, declaredByStaffId: true, declaredAt: true },
      orderBy: [{ declaredAt: "desc" }, { id: "desc" }],
    });
    const byInvoice = new Map<string, Omit<InvoicePaymentDeclaration, "id" | "invoiceId">[]>();
    for (const row of rows) {
      const entries = byInvoice.get(row.invoiceId) ?? [];
      entries.push({
        state: stateOf(row.state),
        staffId: row.declaredByStaffId,
        at: row.declaredAt,
      });
      byInvoice.set(row.invoiceId, entries);
    }
    return byInvoice;
  }
}
