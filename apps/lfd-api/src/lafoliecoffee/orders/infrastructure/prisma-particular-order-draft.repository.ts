import {
  particularOrderDraftPayloadSchema,
  type ParticularOrderDraftPayload,
} from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import {
  ParticularOrderDraftRepository,
  type PendingParticularDraft,
  type StoredParticularDraft,
} from "../domain/ports/particular-order-draft.repository.js";

/**
 * Le brouillon d'un particulier en Postgres (`particular_order_drafts`), dans une
 * colonne `jsonb` revalidée à la relecture : illisible, il est rendu absent —
 * repartir d'un écran vide vaut mieux qu'une saisie à moitié restaurée.
 */
@Injectable()
export class PrismaParticularOrderDraftRepository extends ParticularOrderDraftRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ids: IdGenerator,
  ) {
    super();
  }

  async find(buyerUserId: string): Promise<StoredParticularDraft | null> {
    const row = await this.prisma.particularOrderDraft.findUnique({
      where: { buyerUserId },
      select: { payload: true, savedByStaffId: true, updatedAt: true },
    });
    const payload = row === null ? null : readPayload(row.payload);
    return row === null || payload === null
      ? null
      : { payload, savedAt: row.updatedAt, savedByStaffId: row.savedByStaffId };
  }

  async pending(): Promise<readonly PendingParticularDraft[]> {
    const rows = await this.prisma.particularOrderDraft.findMany({
      select: { buyerUserId: true, payload: true, savedByStaffId: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((row) => ({
      buyerUserId: row.buyerUserId,
      payload: readPayload(row.payload),
      savedAt: row.updatedAt,
      savedByStaffId: row.savedByStaffId,
    }));
  }

  async save(
    buyerUserId: string,
    payload: ParticularOrderDraftPayload,
    savedByStaffId: string,
  ): Promise<StoredParticularDraft> {
    const data = { payload, savedByStaffId };
    const row = await this.prisma.particularOrderDraft.upsert({
      where: { buyerUserId },
      create: { id: this.ids.next(), buyerUserId, ...data },
      update: data,
      select: { updatedAt: true, savedByStaffId: true },
    });
    return { payload, savedAt: row.updatedAt, savedByStaffId: row.savedByStaffId };
  }

  async discard(buyerUserId: string): Promise<void> {
    await this.prisma.particularOrderDraft.deleteMany({ where: { buyerUserId } });
  }
}

function readPayload(stored: unknown): ParticularOrderDraftPayload | null {
  const parsed = particularOrderDraftPayloadSchema.safeParse(stored);
  return parsed.success ? parsed.data : null;
}
