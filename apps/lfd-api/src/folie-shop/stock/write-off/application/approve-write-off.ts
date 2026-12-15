import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { WriteOffNotFoundError } from "../domain/errors/write-off-errors.js";
import { WriteOffRepository } from "../domain/ports/write-off.repository.js";
import { WRITE_OFF_FACTS, WRITE_OFF_SUBJECT } from "../domain/write-off-facts.js";
import { FreeStock } from "./write-off-support.js";

export class ApproveWriteOffCommand {
  constructor(
    readonly writeOffId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Approuve une perte** au-dessus du seuil : ses pièces sortent maintenant,
 * si elles sont encore libres (`plan-stock.md`, § 5.8).
 *
 * @throws {OwnWriteOffApprovalError} c'est la personne qui l'a déclarée.
 */
@CommandHandler(ApproveWriteOffCommand)
export class ApproveWriteOffHandler implements ICommandHandler<ApproveWriteOffCommand, void> {
  constructor(
    private readonly writeOffs: WriteOffRepository,
    private readonly locations: StockLocationRepository,
    private readonly stock: FreeStock,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ writeOffId, staffUserId }: ApproveWriteOffCommand): Promise<void> {
    await this.uow.run(async () => {
      const writeOff = await this.writeOffs.load(writeOffId);
      if (writeOff === null) {
        throw new WriteOffNotFoundError(writeOffId);
      }
      writeOff.approve(staffUserId, this.clock.now());
      const location = await requireLocation(this.locations, writeOff.locationId);
      await this.stock.claim(location, writeOff.lines);
      await this.stock.post(writeOff);
      await this.writeOffs.save(writeOff);
      await this.journal.append({
        type: WRITE_OFF_FACTS.approved,
        subjectType: WRITE_OFF_SUBJECT,
        subjectId: writeOff.id,
        payload: { subjectLabel: writeOff.reference, pieces: writeOff.pieces },
      });
    });
  }
}
