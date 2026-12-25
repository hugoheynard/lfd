import type { OrderClientele } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { GiftOffer } from "../domain/entities/gift-offer.js";
import { GiftOffersReader, OpenGiftOffersReader } from "../domain/ports/gift-offers.reader.js";

/**
 * Les offres ouvertes, en une lecture bornée par la base. La règle reste à
 * l'agrégat : `isOpenTo` rejuge chaque ligne, le `where` ne fait que ne pas
 * charger les offres passées.
 */
@Injectable()
export class PrismaOpenGiftOffersReader extends OpenGiftOffersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async openTo(clientele: OrderClientele, at: Date): Promise<readonly GiftOffer[]> {
    const rows = await this.prisma.orderGiftOffer.findMany({
      where: {
        archivedAt: null,
        pausedAt: null,
        startsAt: { lte: at },
        OR: [{ endsAt: null }, { endsAt: { gt: at } }],
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    });
    return rows
      .map((row) => GiftOffer.reconstitute(row))
      .filter((offer) => offer.isOpenTo(clientele, at));
  }
}

/** Les offres de l'équipe, archivées comprises. */
@Injectable()
export class PrismaGiftOffersReader extends GiftOffersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(): Promise<readonly GiftOffer[]> {
    const rows = await this.prisma.orderGiftOffer.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return rows.map((row) => GiftOffer.reconstitute(row));
  }

  async find(id: string): Promise<GiftOffer | null> {
    const row = await this.prisma.orderGiftOffer.findUnique({ where: { id } });
    return row === null ? null : GiftOffer.reconstitute(row);
  }
}
