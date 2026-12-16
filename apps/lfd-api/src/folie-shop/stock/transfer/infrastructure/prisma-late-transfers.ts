import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { LateTransfers, type LateTransfer } from "../domain/ports/late-transfers.js";
import { dateColumnOf } from "./transfer.mapper.js";

/** `AAAA-MM-JJ` : une colonne `DATE` se relit à minuit UTC. */
const DAY_LENGTH = 10;

interface LateRow {
  readonly id: string;
  readonly reference: string;
  readonly origin: string;
  readonly destination: string;
  readonly expected_arrival_on: Date;
}

/** Les retards sans avis pour LEUR date prévue, et la marque unique `(transfert, date prévue)`. */
@Injectable()
export class PrismaLateTransfers extends LateTransfers {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async unnoticed(today: string, limit: number): Promise<readonly LateTransfer[]> {
    const rows = await this.prisma.$queryRaw<LateRow[]>`
      SELECT t."id", t."reference", o."name" AS "origin", d."name" AS "destination",
             t."expected_arrival_on"
        FROM "folie_shop"."stock_transfer" t
        JOIN "folie_shop"."stock_location" o ON o."id" = t."origin_id"
        JOIN "folie_shop"."stock_location" d ON d."id" = t."destination_id"
       WHERE t."status" = 'shipped'
         AND t."expected_arrival_on" < ${dateColumnOf(today)}::date
         AND NOT EXISTS (
           SELECT 1 FROM "folie_shop"."stock_transfer_lateness_notice" n
            WHERE n."transfer_id" = t."id"
              AND n."expected_arrival_on" = t."expected_arrival_on")
       ORDER BY t."expected_arrival_on", t."id"
       LIMIT ${limit}`;
    return rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      originName: row.origin,
      destinationName: row.destination,
      expectedArrivalOn: row.expected_arrival_on.toISOString().slice(0, DAY_LENGTH),
    }));
  }

  async markNoticed({ id, expectedArrivalOn }: LateTransfer, at: Date): Promise<boolean> {
    const { count } = await this.prisma.folieShopStockTransferLatenessNotice.createMany({
      data: [{ transferId: id, expectedArrivalOn: new Date(expectedArrivalOn), noticedAt: at }],
      skipDuplicates: true,
    });
    return count === 1;
  }
}
