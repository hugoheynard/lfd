import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { WriteOffNotFoundError } from "../domain/errors/write-off-errors.js";
import { WriteOffRepository } from "../domain/ports/write-off.repository.js";
import { WRITE_OFF_FACTS, WRITE_OFF_SUBJECT } from "../domain/write-off-facts.js";

export class RejectWriteOffCommand {
  constructor(
    readonly writeOffId: string,
    readonly reason: string,
    readonly staffUserId: string,
  ) {}
}

/** Refuse une perte en attente, avec le motif : rien ne sort du stock. */
@CommandHandler(RejectWriteOffCommand)
export class RejectWriteOffHandler implements ICommandHandler<RejectWriteOffCommand, void> {
  constructor(
    private readonly writeOffs: WriteOffRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ writeOffId, reason, staffUserId }: RejectWriteOffCommand): Promise<void> {
    await this.uow.run(async () => {
      const writeOff = await this.writeOffs.load(writeOffId);
      if (writeOff === null) {
        throw new WriteOffNotFoundError(writeOffId);
      }
      const kept = writeOff.reject(reason, staffUserId, this.clock.now());
      await this.writeOffs.save(writeOff);
      await this.journal.append({
        type: WRITE_OFF_FACTS.rejected,
        subjectType: WRITE_OFF_SUBJECT,
        subjectId: writeOff.id,
        payload: { subjectLabel: writeOff.reference, reason: kept },
      });
    });
  }
}
