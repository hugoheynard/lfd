import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { PlanningLock } from "../domain/ports/planning-lock.js";

/** Verrou consultatif **transactionnel** : le `COMMIT` ou le `ROLLBACK` le libère. */
@Injectable()
export class PrismaPlanningLock extends PlanningLock {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hold(): Promise<void> {
    await this.prisma
      .$queryRaw`SELECT pg_advisory_xact_lock(hashtext('folie_shop.purchasing.proposal'))::text AS locked`;
  }
}
