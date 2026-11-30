import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { HandedOverNoteVersionReader } from "../domain/ports/handed-over-note-version.reader.js";

/** Le bon de rang 1 — le seul que le remplacement admet. */
const FIRST_RANK = 1;

/** La version du bon de rang 1 remis, par `(order_id, rank)`, unique. */
@Injectable()
export class PrismaHandedOverNoteVersionReader extends HandedOverNoteVersionReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async versionOf(orderId: string): Promise<number | null> {
    const note = await this.prisma.deliveryNote.findUnique({
      where: { orderId_rank: { orderId, rank: FIRST_RANK } },
      select: { status: true, contentVersion: true },
    });
    return note?.status === "handed_over" ? note.contentVersion : null;
  }
}
