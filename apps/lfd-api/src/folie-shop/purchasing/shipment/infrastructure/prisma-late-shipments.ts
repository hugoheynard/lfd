import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { dateColumnOf, dayOf } from "../../purchase-order/infrastructure/purchase-order.mapper.js";
import { ON_THE_WAY } from "../domain/entities/shipment.js";
import { LateShipments, type LateShipment } from "../domain/ports/late-shipments.js";

interface LateRow {
  readonly id: string;
  readonly reference: string;
  readonly carrier: string | null;
  readonly expected_arrival_on: Date;
}

/** Les retards sans avis pour LEUR date prévue, et la marque unique `(conteneur, date prévue)`. */
@Injectable()
export class PrismaLateShipments extends LateShipments {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async unnoticed(today: string, limit: number): Promise<readonly LateShipment[]> {
    const statuses = [...ON_THE_WAY];
    const rows = await this.prisma.$queryRaw<LateRow[]>`
      SELECT s."id", s."reference", s."carrier", s."expected_arrival_on"
        FROM "folie_shop"."shipment" s
       WHERE s."status"::text = ANY(${statuses})
         AND s."expected_arrival_on" < ${dateColumnOf(today)}::date
         AND NOT EXISTS (
           SELECT 1 FROM "folie_shop"."shipment_lateness_notice" n
            WHERE n."shipment_id" = s."id"
              AND n."expected_arrival_on" = s."expected_arrival_on")
       ORDER BY s."expected_arrival_on", s."id"
       LIMIT ${limit}`;
    return rows.map((row) => ({
      id: row.id,
      reference: row.reference,
      carrier: row.carrier,
      expectedArrivalOn: dayOf(row.expected_arrival_on),
    }));
  }

  async markNoticed(shipment: LateShipment, at: Date): Promise<boolean> {
    const { count } = await this.prisma.folieShopShipmentLatenessNotice.createMany({
      data: [
        {
          shipmentId: shipment.id,
          expectedArrivalOn: dateColumnOf(shipment.expectedArrivalOn),
          noticedAt: at,
        },
      ],
      skipDuplicates: true,
    });
    return count === 1;
  }
}
