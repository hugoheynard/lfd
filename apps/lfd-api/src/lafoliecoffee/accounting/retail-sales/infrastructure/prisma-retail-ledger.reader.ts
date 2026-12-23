import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  RetailLedgerReader,
  type RetailLedgerEntry,
} from "../domain/ports/retail-ledger.reader.js";
import { dayOfColumn, movementOf, retailSaleOf } from "./retail-sale.mapper.js";

/** Une écriture, et l'instant qui la range. */
interface Recorded {
  readonly entry: RetailLedgerEntry;
  readonly at: Date;
}

/**
 * Ce qui reste à exporter se cherche en base, par identifiant : l'historique
 * n'est pas relu à chaque ouverture de l'écran.
 */
@Injectable()
export class PrismaRetailLedgerReader extends RetailLedgerReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async pending(): Promise<readonly RetailLedgerEntry[]> {
    const recorded = [...(await this.sales()), ...(await this.movements())];
    return recorded.sort(byRecording).map(({ entry }) => entry);
  }

  private async sales(): Promise<readonly Recorded[]> {
    const ids = await this.prisma.$queryRaw<readonly { readonly id: string }[]>`
      SELECT s."id" FROM "public"."retail_sale" s
       WHERE NOT EXISTS (SELECT 1 FROM "public"."ledger_export_retail_entry" e
                          WHERE e."entry_id" = s."id")`;
    const rows = await this.prisma.retailSale.findMany({
      where: { id: { in: ids.map(({ id }) => id) } },
    });
    return rows.map((row) => {
      const sale = retailSaleOf({ ...row, movements: [] }).toState();
      return {
        at: sale.recordedAt,
        entry: {
          id: sale.id,
          saleId: sale.id,
          kind: "retail_sale",
          legalEntityId: sale.legalEntityId,
          orderNumber: sale.orderNumber,
          day: dayOfColumn(row.settledOn),
          amounts: sale.amounts,
          paymentAccounts: sale.paymentAccounts,
        },
      };
    });
  }

  private async movements(): Promise<readonly Recorded[]> {
    const ids = await this.prisma.$queryRaw<readonly { readonly id: string }[]>`
      SELECT m."id" FROM "public"."retail_sale_movement" m
       WHERE NOT EXISTS (SELECT 1 FROM "public"."ledger_export_retail_entry" e
                          WHERE e."entry_id" = m."id")`;
    const rows = await this.prisma.retailSaleMovement.findMany({
      where: { id: { in: ids.map(({ id }) => id) } },
      include: { retailSale: { select: { legalEntityId: true, orderNumber: true } } },
    });
    return rows.map(({ retailSale, ...row }) => {
      const movement = movementOf(row);
      return {
        at: movement.recordedAt,
        entry: {
          id: movement.id,
          saleId: row.retailSaleId,
          kind: movement.kind,
          legalEntityId: retailSale.legalEntityId,
          orderNumber: retailSale.orderNumber,
          day: instantToLocal(movement.recordedAt).day,
          amounts: movement.amounts,
          paymentAccounts: [movement.paymentAccount],
        },
      };
    });
  }
}

/** Au même instant, la vente d'abord, puis l'identifiant (ULID), qui suit l'écriture. */
function byRecording(left: Recorded, right: Recorded): number {
  const saleFirst = (one: Recorded): number => (one.entry.kind === "retail_sale" ? 0 : 1);
  return (
    left.at.getTime() - right.at.getTime() ||
    saleFirst(left) - saleFirst(right) ||
    (left.entry.id < right.entry.id ? -1 : 1)
  );
}
