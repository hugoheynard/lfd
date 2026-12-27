import { Injectable } from "@nestjs/common";

import { FieldCipher } from "../../../../platform/crypto/field-cipher.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TicketingKeyRingRepository } from "../domain/ports/ticketing-key-ring.repository.js";
import type { TicketingKeyRing } from "../domain/ticketing-key-ring.js";
import type { TicketingKeyPurpose } from "../domain/ticketing-key.js";
import { openKeys, type OpenedTicketingKeys } from "./sealed-ticketing-key.js";
import { TicketingKeySource } from "./ticketing-key-source.js";

@Injectable()
export class PrismaTicketingKeySource extends TicketingKeySource {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
  ) {
    super();
  }

  async readAll(): Promise<OpenedTicketingKeys> {
    const rows = await this.prisma.folieEventTicketingKey.findMany({ orderBy: { id: "asc" } });
    return openKeys(this.cipher, rows);
  }
}

/** Le verrou consultatif de l'usage, relâché à la fin de la transaction, puis ses lignes. */
@Injectable()
export class PrismaTicketingKeyRingRepository extends TicketingKeyRingRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
  ) {
    super();
  }

  async loadForUpdate(purpose: TicketingKeyPurpose): Promise<TicketingKeyRing> {
    const key = `folie_event.ticketing-key:${purpose}`;
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    const rows = await this.prisma.folieEventTicketingKey.findMany({
      where: { purpose },
      orderBy: { id: "asc" },
    });
    const { ticketQr, accessLink } = openKeys(this.cipher, rows);
    return purpose === "ticket_qr" ? ticketQr.ring : accessLink.ring;
  }

  async save(ring: TicketingKeyRing): Promise<void> {
    const added = ring.toInsert().map(({ key, made }) => ({
      id: key.id,
      purpose: ring.purpose,
      secretSealed: made.secretSealed,
      publicSpki: made.publicSpki,
      signsFrom: key.signsFrom,
      createdAt: key.createdAt,
      createdBy: key.createdBy,
    }));
    if (added.length > 0) {
      await this.prisma.folieEventTicketingKey.createMany({ data: added });
    }
    for (const { id, withdrawal } of ring.toWithdraw()) {
      await this.prisma.folieEventTicketingKey.updateMany({
        where: { id, withdrawnAt: null },
        data: { withdrawnAt: withdrawal?.at ?? null, withdrawnBy: withdrawal?.by ?? null },
      });
    }
  }
}
