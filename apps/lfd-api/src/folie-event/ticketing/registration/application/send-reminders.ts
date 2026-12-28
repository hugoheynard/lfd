import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { FolieEventMails } from "../../mails/application/folie-event-mails.js";
import { HolderTicketsReader } from "../../tickets/domain/ports/holder-tickets.reader.js";
import {
  DueRemindersReader,
  RegistrationRepository,
} from "../domain/ports/registration.repository.js";

/** La veille : une séance qui commence dans moins de 24 heures. */
export const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;

export class SendRemindersCommand {}

/** Ce que le balayage a fait : combien de rappels demandés. */
export interface FolieEventReminderSweepReport {
  readonly reminded: number;
}

/**
 * **Le rappel de la veille** (`plan-e2.md`, § 6) — appelé chaque heure par le
 * cron. Une inscription par transaction : `reminded_at` posé
 * conditionnellement, et l'e-mail `folie-event.reminder`
 * (`fe.reminder:<inscription>`) demandé avec lui. Une heure manquée se
 * rattrape à la suivante ; un balayage qui échoue retarde un rappel, il ne le
 * perd pas.
 */
@CommandHandler(SendRemindersCommand)
export class SendRemindersHandler implements ICommandHandler<
  SendRemindersCommand,
  FolieEventReminderSweepReport
> {
  constructor(
    private readonly due: DueRemindersReader,
    private readonly registrations: RegistrationRepository,
    private readonly holders: HolderTicketsReader,
    private readonly mails: FolieEventMails,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(_command: SendRemindersCommand): Promise<FolieEventReminderSweepReport> {
    const at = this.clock.now();
    let reminded = 0;
    for (const registrationId of await this.due.due(at, REMINDER_WINDOW_MS)) {
      if (await this.remind(registrationId, at)) {
        reminded += 1;
      }
    }
    return { reminded };
  }

  private remind(registrationId: string, at: Date): Promise<boolean> {
    return this.unitOfWork.run(async () => {
      const registration = await this.registrations.load(registrationId);
      if (registration?.remind(at) !== true) {
        return false;
      }
      if (!(await this.registrations.saveReminder(registration))) {
        return false;
      }
      const found = await this.holders.of({ kind: "registration", id: registrationId });
      if (found !== null) {
        await this.mails.reminder(found, `fe.reminder:${registrationId}`);
      }
      return true;
    });
  }
}
