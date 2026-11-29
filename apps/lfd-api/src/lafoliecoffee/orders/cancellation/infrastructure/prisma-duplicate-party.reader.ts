import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { DuplicatePartyReader } from "../domain/ports/duplicate-party.reader.js";
import { payerKeyOf, type DuplicateParty } from "../domain/services/observed-cancellation.js";

/**
 * Les deux commandes d'un doublon, par le client ROUTÉ : sous les verrous
 * que le geste vient de prendre, la lecture voit ce qu'un geste concurrent a
 * validé avant lui. Aucun mur tenant ici : la garde compare deux commandes que
 * l'équipe désigne, et refuse un payeur différent.
 */
@Injectable()
export class PrismaDuplicatePartyReader extends DuplicatePartyReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async partiesOf(orderIds: readonly string[]): Promise<readonly DuplicateParty[]> {
    if (orderIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] } },
      select: {
        id: true,
        status: true,
        companyId: true,
        billedCompanyId: true,
        placedByUserId: true,
        cancellationKeptOrderId: true,
      },
    });
    return rows.map((row) => ({
      orderId: row.id,
      status: row.status,
      payer: payerKeyOf(row),
      keptOrderId: row.cancellationKeptOrderId,
    }));
  }
}
