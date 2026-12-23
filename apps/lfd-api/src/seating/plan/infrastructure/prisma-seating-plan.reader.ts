import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import type { SeatingPlan } from "../domain/entities/seating-plan.js";
import { SeatingPlanReader } from "../domain/ports/seating-plan.reader.js";
import type { LiveBookings } from "../domain/ports/seating-plan.repository.js";
import { readPlan } from "./plan-rows.js";

@Injectable()
export class PrismaSeatingPlanReader extends SeatingPlanReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  find(subject: SeatingRef, live: LiveBookings): Promise<SeatingPlan | null> {
    return readPlan(this.prisma, subject, live);
  }
}
