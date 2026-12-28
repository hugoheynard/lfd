import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { DoorAccess } from "../domain/door-access.js";
import { DoorAccessRepository } from "../domain/ports/door-access.repository.js";
import { toDoorAccess } from "./door-access.mapper.js";

@Injectable()
export class PrismaDoorAccessRepository extends DoorAccessRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(access: DoorAccess): Promise<void> {
    await this.prisma.folieEventDoorAccess.create({ data: { ...access.snapshot() } });
  }

  async load(id: string, legalEntityIds: readonly string[]): Promise<DoorAccess | null> {
    const row = await this.prisma.folieEventDoorAccess.findFirst({
      where: { id, legalEntityId: { in: [...legalEntityIds] } },
    });
    return row === null ? null : toDoorAccess(row);
  }

  async loadByOpening(openingHash: string): Promise<DoorAccess | null> {
    const row = await this.prisma.folieEventDoorAccess.findUnique({ where: { openingHash } });
    return row === null ? null : toDoorAccess(row);
  }

  /**
   * Une écriture conditionnelle plutôt qu'un chargement verrouillé : deux
   * téléphones qui lisent le même code en même temps, un seul voit sa ligne
   * changer. La condition redit ce que l'agrégat a jugé, en base.
   */
  async saveOpening(access: DoorAccess): Promise<boolean> {
    const { id, legalEntityId, openedAt, secretHash } = access.snapshot();
    if (openedAt === null || secretHash === null) {
      return false;
    }
    const { count } = await this.prisma.folieEventDoorAccess.updateMany({
      where: {
        id,
        legalEntityId,
        openedAt: null,
        revokedAt: null,
        openingExpiresAt: { gt: openedAt },
      },
      data: { openedAt, secretHash },
    });
    return count === 1;
  }

  async saveRevocation(access: DoorAccess): Promise<boolean> {
    const { id, legalEntityId, revokedAt, revokedBy } = access.snapshot();
    if (revokedAt === null || revokedBy === null) {
      return false;
    }
    const { count } = await this.prisma.folieEventDoorAccess.updateMany({
      where: { id, legalEntityId, revokedAt: null },
      data: { revokedAt, revokedBy },
    });
    return count === 1;
  }
}
