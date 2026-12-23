import { Injectable } from "@nestjs/common";

import {
  SeatingTableReader,
  type OnlineWindow,
  type SeatingVisit,
} from "../../../../seating/channels/guests/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { OnlineTicketChangesClosedError } from "../../tickets/domain/ticket-errors.js";

/** Jusqu'à quand le public dit qui vient : la date limite du plan ; sans plan, le début de la séance. */
@Injectable()
export class OnlineChanges {
  constructor(
    private readonly table: SeatingTableReader,
    private readonly clock: Clock,
  ) {}

  async windowOf(visit: SeatingVisit): Promise<OnlineWindow> {
    return (
      (await this.table.windowOf(visit)) ?? {
        open: this.clock.now().getTime() < visit.startsAt.getTime(),
        closesAt: visit.startsAt,
      }
    );
  }

  /** @throws {OnlineTicketChangesClosedError} */
  async assertOpen(visit: SeatingVisit): Promise<void> {
    if (!(await this.windowOf(visit)).open) {
      throw new OnlineTicketChangesClosedError();
    }
  }
}
