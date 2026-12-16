import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { dateColumnOf } from "../../purchase-order/infrastructure/purchase-order.mapper.js";
import type { SupplierReturnLine } from "../domain/entities/supplier-return-state.js";
import { SupplierReturn } from "../domain/entities/supplier-return.js";
import { CreditNumberTakenError } from "../domain/errors/supplier-return-errors.js";
import { SupplierReturnRepository } from "../domain/ports/supplier-return.repository.js";
import type { SupplierCreditSnapshot } from "../domain/value-objects/supplier-credit.js";
import { RETURN_PARTS, toSnapshot } from "./supplier-return.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture du retour. `load` verrouille sa ligne
 * (`FOR UPDATE`) jusqu'au `COMMIT`. `save` écrit ses lignes d'abord et son
 * état en dernier : une fois parti, la base refuserait ses lignes.
 */
@Injectable()
export class PrismaSupplierReturnRepository extends SupplierReturnRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<SupplierReturn | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."supplier_return" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopSupplierReturn.findUnique({
      where: { id },
      include: RETURN_PARTS,
    });
    return row === null ? null : SupplierReturn.rehydrate(toSnapshot(row));
  }

  async save(supplierReturn: SupplierReturn): Promise<void> {
    const { id, reference, supplierId, orderId, draftedAt, lines, settlement, ...state } =
      supplierReturn.toPersistence();
    const stored = await this.prisma.folieShopSupplierReturn.findUnique({
      where: { id },
      select: { status: true },
    });
    if (stored === null) {
      await this.prisma.folieShopSupplierReturn.create({
        data: { id, reference, supplierId, orderId, draftedAt },
      });
    }
    if (stored === null || stored.status === "draft") {
      await this.saveLines(id, lines);
    }
    if (settlement?.outcome === "credited") {
      await this.saveCredit(id, supplierId, settlement.credit);
    }
    await this.prisma.folieShopSupplierReturn.update({
      where: { id },
      data: {
        ...state,
        outcome: settlement?.outcome ?? null,
        refusalReason: settlement?.outcome === "refused" ? settlement.refusalReason : null,
      },
    });
  }

  /** Une ligne retirée d'un brouillon disparaît : rien ne la cite. */
  private async saveLines(returnId: string, lines: readonly SupplierReturnLine[]): Promise<void> {
    await this.prisma.folieShopSupplierReturnLine.deleteMany({ where: { returnId } });
    await this.prisma.folieShopSupplierReturnLine.createMany({
      data: lines.map(({ sku, ...line }) => ({ ...line, returnId, itemRef: sku })),
    });
  }

  private async saveCredit(
    returnId: string,
    supplierId: string,
    credit: SupplierCreditSnapshot,
  ): Promise<void> {
    try {
      await this.prisma.folieShopSupplierCredit.create({
        data: { ...credit, returnId, supplierId, issuedOn: dateColumnOf(credit.issuedOn) },
      });
    } catch (error: unknown) {
      throw violatedConstraint(error)?.includes("supplier_credit_number") === true
        ? new CreditNumberTakenError(credit.number)
        : error;
    }
  }
}
