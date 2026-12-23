import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { OfferReportReader, type OfferReportLine } from "../domain/ports/offer-report.reader.js";
import { OFFER_REASONS, type OfferReason } from "../domain/ticket-offer.js";

interface ReportRow {
  readonly reason: string;
  readonly offered_by: string;
  readonly valid_count: number;
  readonly valid_value_cents: number;
  readonly cancelled_count: number;
}

function reasonOf(value: string): OfferReason {
  const found = OFFER_REASONS.find((reason) => reason === value);
  if (found === undefined) {
    throw new CorruptedRecordError("folie_event.ticket_offer.reason");
  }
  return found;
}

/**
 * Le bilan en une requête : chaque offre et son billet, comptés en base, la
 * société dans le `where`. Un billet entré compte avec les offerts donnés
 * (`plan-e3.md`, § 6.3). Une offre reportée compte par son réémis (l'offre
 * racine) ; le billet d'avant, annulé par le report, n'est pas une offre annulée.
 */
@Injectable()
export class PrismaOfferReportReader extends OfferReportReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(eventId: string, legalEntityId: string): Promise<readonly OfferReportLine[]> {
    const rows = await this.prisma.$queryRaw<readonly ReportRow[]>`
      SELECT o."reason", o."offered_by",
             (count(*) FILTER (WHERE t."state" IN ('valid', 'used')))::int AS "valid_count",
             (coalesce(sum(o."value_cents") FILTER (WHERE t."state" IN ('valid', 'used')), 0))::int AS "valid_value_cents",
             (count(*) FILTER (WHERE t."state" = 'cancelled' AND t."cancellation_reason" NOT IN ('rescheduled', 'transferred')))::int AS "cancelled_count"
        FROM "folie_event"."ticket_offer" o
        JOIN "folie_event"."ticket" t
          ON (t."offer_id" = o."id" OR t."reissued_offer_id" = o."id") AND t."legal_entity_id" = o."legal_entity_id"
       WHERE o."event_id" = ${eventId} AND o."legal_entity_id" = ${legalEntityId}
       GROUP BY o."reason", o."offered_by"
       ORDER BY o."reason", o."offered_by"`;
    return rows.map((row) => ({
      reason: reasonOf(row.reason),
      offeredBy: row.offered_by,
      validCount: row.valid_count,
      validValueCents: row.valid_value_cents,
      cancelledCount: row.cancelled_count,
    }));
  }
}
