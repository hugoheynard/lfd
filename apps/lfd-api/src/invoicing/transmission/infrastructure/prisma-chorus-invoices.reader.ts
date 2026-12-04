import { Injectable } from "@nestjs/common";

import { EntityNames } from "../../../legal-entities/channels/readings/entity-names.js";
import type { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { isPublicInvoice } from "../../documents/domain/services/public-invoice-due.js";
import { COMMERCIAL_INVOICE } from "../../invoice/domain/entities/invoice.types.js";
import {
  ChorusInvoicesReader,
  type ChorusInvoicesFilter,
  type ChorusListedInvoice,
} from "../domain/ports/chorus-invoices.reader.js";
import {
  CHORUS_INVOICE_SELECT,
  chorusInvoiceRowOf,
  type ChorusInvoiceSelected,
  chorusListedOf,
  PUBLIC_LEGAL_FORMS,
} from "./chorus-deposit-rows.js";

const DEPOSITED = "deposited";

/**
 * La page « Chorus Pro » : une requête par liste, la pièce et son journal
 * ensemble — les deux tables sont au bloc. La nature publique se lit sur la
 * forme juridique figée de l'acheteur, puis le domaine la rejuge
 * (`isPublicInvoice`) ; le nom de l'entité vient du canal de la société.
 */
@Injectable()
export class PrismaChorusInvoicesReader extends ChorusInvoicesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entityNames: EntityNames,
  ) {
    super();
  }

  async toDeposit(filter: ChorusInvoicesFilter): Promise<readonly ChorusListedInvoice[]> {
    const rows = await this.prisma.invoice.findMany({
      where: {
        ...publicInvoicesOf(filter),
        creditNotes: { none: {} },
        chorusDeposits: { none: {} },
      },
      select: CHORUS_INVOICE_SELECT,
      orderBy: [{ issuedOn: "asc" }, { number: "asc" }],
    });
    return (await this.listed(rows)).filter((invoice) => isPublicInvoice(invoice));
  }

  async deposited(filter: ChorusInvoicesFilter): Promise<readonly ChorusListedInvoice[]> {
    const rows = await this.prisma.invoice.findMany({
      where: { ...publicInvoicesOf(filter), chorusDeposits: { some: { kind: DEPOSITED } } },
      select: CHORUS_INVOICE_SELECT,
      orderBy: { number: "desc" },
    });
    return (await this.listed(rows))
      .filter((invoice) => isPublicInvoice(invoice))
      .sort((a, b) => (b.standing.depositedOn ?? "").localeCompare(a.standing.depositedOn ?? ""));
  }

  private async listed(
    selected: readonly ChorusInvoiceSelected[],
  ): Promise<readonly ChorusListedInvoice[]> {
    const rows = selected.map(chorusInvoiceRowOf);
    const names = await this.entityNames.namesOf(rows.map((row) => row.legalEntityId));
    return rows.map((row) => chorusListedOf(row, names));
  }
}

/** Une facture (380) d'un acheteur à forme juridique publique, d'une société ou de toutes. */
function publicInvoicesOf(filter: ChorusInvoicesFilter): Prisma.InvoiceWhereInput {
  return {
    type: COMMERCIAL_INVOICE,
    OR: PUBLIC_LEGAL_FORMS.map((form) => ({ buyer: { path: ["legalForm"], equals: form } })),
    ...(filter.legalEntityId === null ? {} : { legalEntityId: filter.legalEntityId }),
  };
}
