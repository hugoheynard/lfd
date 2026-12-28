import { Injectable } from "@nestjs/common";

import type { FolieEventOfferLink as LinkRow } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { offerReason } from "../../offers/domain/ticket-offer.js";
import { OfferLink, type OfferLinkSnapshot } from "../domain/offer-link.js";
import { OfferLinkRepository, type OfferLinkClaim } from "../domain/ports/offer-link.repository.js";
import { OfferLinksReader, type ListedOfferLink } from "../domain/ports/offer-links.reader.js";

function snapshotOf(row: LinkRow): OfferLinkSnapshot {
  return { ...row, reason: offerReason(row.reason) };
}

@Injectable()
export class PrismaOfferLinkRepository extends OfferLinkRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(link: OfferLink): Promise<void> {
    await this.prisma.folieEventOfferLink.create({ data: link.snapshot() });
  }

  async sessionOf(linkId: string): Promise<string | null> {
    const row = await this.prisma.folieEventOfferLink.findUnique({
      where: { id: linkId },
      select: { sessionId: true },
    });
    return row?.sessionId ?? null;
  }

  async load(linkId: string) {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_event"."offer_link" WHERE "id" = ${linkId} FOR UPDATE`;
    const row = await this.prisma.folieEventOfferLink.findUnique({ where: { id: linkId } });
    if (row === null) {
      return null;
    }
    const claimed = await this.prisma.folieEventOfferLinkClaim.count({ where: { linkId } });
    return { link: OfferLink.rehydrate(snapshotOf(row)), claimed };
  }

  async saveClosing(link: OfferLink): Promise<void> {
    const { id, closedAt } = link.snapshot();
    await this.prisma.folieEventOfferLink.update({ where: { id }, data: { closedAt } });
  }

  async offerOf(linkId: string, addressPrint: string): Promise<string | null> {
    const row = await this.prisma.folieEventOfferLinkClaim.findUnique({
      where: { linkId_addressPrint: { linkId, addressPrint } },
      select: { offerId: true },
    });
    return row?.offerId ?? null;
  }

  async claim(claim: OfferLinkClaim): Promise<void> {
    await this.prisma.folieEventOfferLinkClaim.create({ data: claim });
  }

  async follow(legalEntityId: string, fromSessionId: string, toSessionId: string): Promise<void> {
    await this.prisma.folieEventOfferLink.updateMany({
      where: { legalEntityId, sessionId: fromSessionId },
      data: { sessionId: toSessionId },
    });
  }
}

@Injectable()
export class PrismaOfferLinksReader extends OfferLinksReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(eventId: string, legalEntityId: string): Promise<readonly ListedOfferLink[]> {
    const rows = await this.prisma.folieEventOfferLink.findMany({
      where: { eventId, legalEntityId },
      include: { _count: { select: { claims: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return rows.map(({ _count, ...row }) => ({ ...snapshotOf(row), claimed: _count.claims }));
  }
}
