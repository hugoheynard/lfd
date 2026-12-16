import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { StockGestureLock } from "../domain/ports/stock-gesture-lock.js";

/** Verrou consultatif **transactionnel** : le `COMMIT` ou le `ROLLBACK` le libère. */
@Injectable()
export class PrismaStockGestureLock extends StockGestureLock {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hold(gesture: string): Promise<void> {
    await this.prisma
      .$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`folie_shop.stock.${gesture}`}))::text AS locked`;
  }
}
