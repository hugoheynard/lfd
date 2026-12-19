import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PromoCodeReader } from "../domain/ports/promo-code.reader.js";
import { PromoCodeRepository } from "../domain/ports/promo-code.repository.js";
import { PromoCode, type PromoCodeSnapshot } from "../domain/promo-code.js";
import { promoCodeSettings, toPromoCodeSnapshot } from "./promo-code.mapper.js";

@Injectable()
export class PrismaPromoCodeRepository extends PromoCodeRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** `ON CONFLICT DO NOTHING` : l'unicité partielle par événement refuse sans lever. */
  async add(code: PromoCode): Promise<boolean> {
    const snapshot = code.snapshot();
    const { count } = await this.prisma.folieEventPromoCode.createMany({
      data: [
        {
          id: snapshot.id,
          legalEntityId: snapshot.legalEntityId,
          eventId: snapshot.eventId,
          code: snapshot.code,
          createdAt: snapshot.createdAt,
          createdBy: snapshot.createdBy,
          ...promoCodeSettings(snapshot),
        },
      ],
      skipDuplicates: true,
    });
    return count === 1;
  }

  async loadForUpdate(
    promoCodeId: string,
    legalEntityIds: readonly string[],
  ): Promise<PromoCode | null> {
    const locked = await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT "id" FROM "folie_event"."promo_code"
       WHERE "id" = ${promoCodeId} AND "legal_entity_id" = ANY(${[...legalEntityIds]}::text[])
       FOR UPDATE`;
    if (locked.length === 0) {
      return null;
    }
    const row = await this.prisma.folieEventPromoCode.findFirst({
      where: { id: promoCodeId, legalEntityId: { in: [...legalEntityIds] } },
    });
    return row === null ? null : PromoCode.restore(toPromoCodeSnapshot(row));
  }

  async save(code: PromoCode): Promise<void> {
    const snapshot = code.snapshot();
    await this.prisma.folieEventPromoCode.updateMany({
      where: { id: snapshot.id, legalEntityId: snapshot.legalEntityId },
      data: promoCodeSettings(snapshot),
    });
  }
}

@Injectable()
export class PrismaPromoCodeReader extends PromoCodeReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async inServiceByCode(eventId: string, code: string): Promise<PromoCodeSnapshot | null> {
    const row = await this.prisma.folieEventPromoCode.findFirst({
      where: { eventId, code, archivedAt: null },
    });
    return row === null ? null : toPromoCodeSnapshot(row);
  }

  async ofEvent(eventId: string, legalEntityId: string): Promise<readonly PromoCodeSnapshot[]> {
    const rows = await this.prisma.folieEventPromoCode.findMany({
      where: { eventId, legalEntityId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return rows.map(toPromoCodeSnapshot);
  }
}
