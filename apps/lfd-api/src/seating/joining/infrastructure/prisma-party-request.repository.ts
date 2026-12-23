import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { subjectKey } from "../../plan/infrastructure/plan-rows.js";
import type { PartyRequest } from "../domain/entities/party-request.js";
import { PartyRequestRepository } from "../domain/ports/party-request.repository.js";
import { toPartyRequest } from "./party-request-rows.js";

@Injectable()
export class PrismaPartyRequestRepository extends PartyRequestRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(subject: SeatingRef, id: string): Promise<PartyRequest | null> {
    const row = await this.prisma.seatingPartyRequest.findFirst({
      where: { ...subjectKey(subject), id },
    });
    return row === null ? null : toPartyRequest(row);
  }

  async pendingOf(subject: SeatingRef, bookingRef: string): Promise<PartyRequest | null> {
    const row = await this.prisma.seatingPartyRequest.findFirst({
      where: { ...subjectKey(subject), bookingRef, outcome: "pending" },
    });
    return row === null ? null : toPartyRequest(row);
  }

  async save(request: PartyRequest): Promise<void> {
    const { id, subject, ...columns } = request.toPersistence();
    await this.prisma.seatingPartyRequest.upsert({
      where: { id, ...subjectKey(subject) },
      create: { id, ...subjectKey(subject), ...columns },
      update: columns,
    });
  }
}
