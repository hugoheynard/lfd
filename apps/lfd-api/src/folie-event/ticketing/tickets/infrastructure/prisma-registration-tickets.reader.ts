import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  RegistrationTicketsReader,
  type RegistrationTickets,
} from "../domain/ports/registration-tickets.reader.js";
import { ticketSnapshotOf } from "./ticket.mapper.js";

@Injectable()
export class PrismaRegistrationTicketsReader extends RegistrationTicketsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(registrationId: string): Promise<RegistrationTickets | null> {
    const row = await this.prisma.folieEventRegistration.findUnique({
      where: { id: registrationId },
      include: { tickets: { orderBy: [{ issuedAt: "asc" }, { id: "asc" }] } },
    });
    if (row === null) {
      return null;
    }
    return {
      registrationId: row.id,
      holderName: row.name,
      language: row.language === "en" ? "en" : "fr",
      tickets: row.tickets.map(ticketSnapshotOf),
    };
  }
}
