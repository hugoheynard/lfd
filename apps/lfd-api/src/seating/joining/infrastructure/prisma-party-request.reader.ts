import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { subjectKey } from "../../plan/infrastructure/plan-rows.js";
import type { PartyRequest } from "../domain/entities/party-request.js";
import { PartyRequestReader } from "../domain/ports/party-request.reader.js";
import { toPartyRequest } from "./party-request-rows.js";

@Injectable()
export class PrismaPartyRequestReader extends PartyRequestReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async pending(subject: SeatingRef): Promise<readonly PartyRequest[]> {
    const rows = await this.prisma.seatingPartyRequest.findMany({
      where: { ...subjectKey(subject), outcome: "pending" },
      orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
    });
    return rows.map(toPartyRequest);
  }

  async latestOf(subject: SeatingRef, bookingRef: string): Promise<PartyRequest | null> {
    const row = await this.prisma.seatingPartyRequest.findFirst({
      where: { ...subjectKey(subject), bookingRef },
      orderBy: [{ requestedAt: "desc" }, { id: "desc" }],
    });
    return row === null ? null : toPartyRequest(row);
  }
}
