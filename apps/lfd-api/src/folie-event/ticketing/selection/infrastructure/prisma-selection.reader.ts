import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { DueSelectionsReader } from "../domain/ports/due-selections.reader.js";
import { SelectionReader } from "../domain/ports/selection.reader.js";
import type { SelectionSnapshot } from "../domain/selection.js";
import { toSelectionSnapshot, WITH_HOLDS } from "./selection.mapper.js";

@Injectable()
export class PrismaSelectionReader extends SelectionReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byId(selectionId: string): Promise<SelectionSnapshot | null> {
    const row = await this.prisma.folieEventSelection.findUnique({
      where: { id: selectionId },
      include: WITH_HOLDS,
    });
    return row === null ? null : toSelectionSnapshot(row);
  }

  async bySecretHash(secretHash: string): Promise<SelectionSnapshot | null> {
    const row = await this.prisma.folieEventSelection.findUnique({
      where: { secretHash },
      include: WITH_HOLDS,
    });
    return row === null ? null : toSelectionSnapshot(row);
  }
}

/** Sur l'index `(state, expires_at)` : une sélection ouverte est rare devant les closes. */
@Injectable()
export class PrismaDueSelectionsReader extends DueSelectionsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async due(at: Date, limit: number): Promise<readonly string[]> {
    const rows = await this.prisma.folieEventSelection.findMany({
      where: { state: "open", expiresAt: { lte: at } },
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
      take: limit,
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  async payingDue(at: Date, limit: number): Promise<readonly string[]> {
    const rows = await this.prisma.folieEventSelection.findMany({
      where: { state: "paying", payingUntil: { lte: at } },
      orderBy: [{ payingUntil: "asc" }, { id: "asc" }],
      take: limit,
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  async dueAtSession(sessionId: string, at: Date): Promise<readonly string[]> {
    const rows = await this.prisma.folieEventSelection.findMany({
      where: {
        state: "open",
        expiresAt: { lte: at },
        holds: { some: { sessionId, state: "held" } },
      },
      orderBy: { id: "asc" },
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }

  async dueOfBuyer(eventId: string, email: string, at: Date): Promise<readonly string[]> {
    const rows = await this.prisma.folieEventSelection.findMany({
      where: { eventId, email, state: "open", expiresAt: { lte: at } },
      orderBy: { id: "asc" },
      select: { id: true },
    });
    return rows.map(({ id }) => id);
  }
}
