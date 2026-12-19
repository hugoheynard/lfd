import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { DueRemindersReader } from "../domain/ports/registration.repository.js";

/** Au plus autant de rappels par balayage ; le reste passe à l'heure suivante. */
const SWEEP_BATCH = 500;

/**
 * Les inscriptions à rappeler, lues sur leurs billets : la séance commence
 * dans la fenêtre (`print_starts_at`, la copie du billet), au moins un billet
 * est valide, et l'inscription est faite assez tôt avant ce début.
 */
@Injectable()
export class PrismaDueRemindersReader extends DueRemindersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async due(at: Date, withinMs: number): Promise<readonly string[]> {
    const until = new Date(at.getTime() + withinMs);
    const rows = await this.prisma.folieEventRegistration.findMany({
      where: {
        remindedAt: null,
        tickets: { some: { state: "valid", printStartsAt: { gt: at, lte: until } } },
      },
      select: {
        id: true,
        registeredAt: true,
        tickets: {
          where: { state: "valid" },
          select: { printStartsAt: true },
          take: 1,
        },
      },
      orderBy: { id: "asc" },
      take: SWEEP_BATCH,
    });
    return rows
      .filter(({ registeredAt, tickets: [ticket] }) =>
        ticket === undefined
          ? false
          : registeredAt.getTime() <= ticket.printStartsAt.getTime() - withinMs,
      )
      .map(({ id }) => id);
  }
}
