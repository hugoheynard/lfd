import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { currentTransaction } from "../../../../platform/database/transaction.store.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import { RetailSalesStart } from "../domain/entities/retail-sales-start.js";
import {
  RetailSalesStartConditionsReader,
  RetailSalesStartRepository,
} from "../domain/ports/retail-sales-start.repository.js";
import { dayColumn, dayOfColumn } from "./retail-sale.mapper.js";

/** Demandé hors transaction : relâché aussitôt, le verrou ne protégerait rien. */
export class RetailSalesStartOutsideTransactionError extends TechnicalError {
  constructor() {
    super(
      "accounting.retail_sales_start.lock_outside_transaction",
      "La date de départ des ventes se lit sous une transaction ouverte : appeler ce port sous UnitOfWork.run.",
    );
  }
}

@Injectable()
export class PrismaRetailSalesStartRepository extends RetailSalesStartRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async loadForSale(legalEntityId: string): Promise<RetailSalesStart> {
    assertInTransaction();
    await this.prisma.$queryRaw`
      SELECT "legal_entity_id" FROM "public"."retail_sales_start"
       WHERE "legal_entity_id" = ${legalEntityId} FOR SHARE`;
    return this.read(legalEntityId);
  }

  async loadForChange(legalEntityId: string): Promise<RetailSalesStart> {
    assertInTransaction();
    await this.prisma.$queryRaw`
      SELECT "legal_entity_id" FROM "public"."retail_sales_start"
       WHERE "legal_entity_id" = ${legalEntityId} FOR UPDATE`;
    return this.read(legalEntityId);
  }

  async save(
    start: RetailSalesStart,
    by: { readonly staffId: string; readonly at: Date },
  ): Promise<void> {
    const { legalEntityId, startsOn } = start.toState();
    const data = {
      startsOn: startsOn === null ? null : dayColumn(startsOn),
      setAt: by.at,
      setByStaffId: by.staffId,
    };
    await this.prisma.retailSalesStart.upsert({
      where: { legalEntityId },
      create: { legalEntityId, ...data },
      update: data,
    });
  }

  private async read(legalEntityId: string): Promise<RetailSalesStart> {
    const row = await this.prisma.retailSalesStart.findUnique({ where: { legalEntityId } });
    return row === null
      ? RetailSalesStart.unset(legalEntityId)
      : RetailSalesStart.fromState({
          legalEntityId,
          startsOn: row.startsOn === null ? null : dayOfColumn(row.startsOn),
        });
  }
}

/** Ce qui fige ou interdit la date : une vente, un premier fichier d'export. */
@Injectable()
export class PrismaRetailSalesStartConditionsReader extends RetailSalesStartConditionsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hasSale(legalEntityId: string): Promise<boolean> {
    const found = await this.prisma.retailSale.findFirst({
      where: { legalEntityId },
      select: { id: true },
    });
    return found !== null;
  }

  async hasLedgerExport(legalEntityId: string): Promise<boolean> {
    const found = await this.prisma.ledgerExport.findFirst({
      where: { legalEntityId },
      select: { id: true },
    });
    return found !== null;
  }
}

function assertInTransaction(): void {
  if (currentTransaction() === undefined) {
    throw new RetailSalesStartOutsideTransactionError();
  }
}
