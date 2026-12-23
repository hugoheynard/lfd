import { Injectable } from "@nestjs/common";

import { GuestSeatsReader, type GuestSeat } from "../../channels/guests/index.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { SeatingPlanReader } from "../../plan/domain/ports/seating-plan.reader.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";

@Injectable()
export class PlannedGuestSeatsReader extends GuestSeatsReader {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly plans: SeatingPlanReader,
  ) {
    super();
  }

  async of(subject: SeatingRef): Promise<ReadonlyMap<string, GuestSeat>> {
    const application = this.walls.forGuests(subject);
    const plan = await this.plans.find(subject, () => application.liveBookings(subject.id));
    if (plan === null) {
      return new Map();
    }
    const { assignments, tables } = plan.toPersistence();
    const numbers = new Map(tables.map(({ id, number }) => [id, number]));
    return new Map(
      assignments.flatMap(({ guestRef, tableId, seatNumber }) => {
        const tableNumber = numbers.get(tableId);
        return tableNumber === undefined ? [] : [[guestRef, { tableNumber, seatNumber }] as const];
      }),
    );
  }
}
