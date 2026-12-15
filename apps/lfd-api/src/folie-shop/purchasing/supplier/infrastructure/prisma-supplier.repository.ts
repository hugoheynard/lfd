import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { Supplier } from "../domain/entities/supplier.js";
import { SupplierNameTakenError } from "../domain/errors/supplier-errors.js";
import { SupplierRepository } from "../domain/ports/supplier.repository.js";
import { toSnapshot } from "./supplier.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture du fournisseur. `load` verrouille la
 * ligne (`FOR UPDATE`) jusqu'au `COMMIT` du geste : archiver un fournisseur
 * et lui commencer une commande se suivent, jamais ne se croisent. L'unicité partielle
 * du nom en service se traduit en l'erreur que le geste lève quand il la voit
 * avant : deux saisies simultanées finissent sur le même message.
 */
@Injectable()
export class PrismaSupplierRepository extends SupplierRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<Supplier | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."supplier" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopSupplier.findUnique({ where: { id } });
    return row === null ? null : Supplier.rehydrate(toSnapshot(row));
  }

  async save(supplier: Supplier): Promise<void> {
    const { id, ...columns } = supplier.toPersistence();
    try {
      await this.prisma.folieShopSupplier.upsert({
        where: { id },
        create: { id, ...columns },
        update: columns,
      });
    } catch (error: unknown) {
      throw violatedConstraint(error)?.includes("active_name") === true
        ? new SupplierNameTakenError(null)
        : error;
    }
  }
}
