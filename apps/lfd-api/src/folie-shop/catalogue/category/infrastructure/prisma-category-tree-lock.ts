import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CategoryTreeLock } from "../domain/ports/category-tree-lock.js";

/** La clé du verrou consultatif de l'arbre des catégories. */
const CATEGORY_TREE_LOCK_KEY = "folie_shop.category_tree";

/**
 * Verrou consultatif **transactionnel** : appelé dans l'unité de travail du
 * geste (le client injecté suit la transaction ambiante), il se libère au
 * `COMMIT` ou au `ROLLBACK`, jamais oublié.
 */
@Injectable()
export class PrismaCategoryTreeLock extends CategoryTreeLock {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async acquire(): Promise<void> {
    await this.prisma
      .$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${CATEGORY_TREE_LOCK_KEY}))::text AS locked`;
  }
}
