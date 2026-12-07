import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { AutoInvoicingStateReader } from "../domain/ports/auto-invoicing-state.reader.js";

/**
 * Le réglage d'une entité, lu dans la transaction de l'appelant (même client
 * Prisma, CLS) : la retenue de l'e-mail se décide avec la facture.
 */
@Injectable()
export class PrismaAutoInvoicingStateReader extends AutoInvoicingStateReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async enabledFor(legalEntityId: string): Promise<boolean> {
    const row = await this.prisma.entityInvoicingSettings.findUnique({
      where: { legalEntityId },
      select: { autoInvoicingSince: true },
    });
    return row !== null && row.autoInvoicingSince !== null;
  }
}
