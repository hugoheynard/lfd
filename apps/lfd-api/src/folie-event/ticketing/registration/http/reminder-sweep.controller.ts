import { Controller, HttpCode, Post, UseGuards, UseInterceptors } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { RecomputeGuard } from "../../../../platform/auth/recompute.guard.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import {
  SendRemindersCommand,
  type FolieEventReminderSweepReport,
} from "../application/send-reminders.js";
import { WarnOfSpacesCommand } from "../../dashboard/application/warn-of-spaces.js";
import { CloseEndedListingsCommand } from "../../resale/application/close-ended-listings.js";
import { ForgetTransferRecipientsCommand } from "../../transfer/application/forget-transfer-recipients.js";

/** Les rappels demandés, les destinataires oubliés d'offres jamais acceptées, les reventes finies. */
export interface FolieEventReminderSweepView extends FolieEventReminderSweepReport {
  readonly forgottenRecipients: number;
  readonly closedListings: number;
  /** Les séances dont les salles ne suivent pas les ventes ; l'équipe n'est prévenue qu'une fois. */
  readonly spaceAlerts: number;
}

/**
 * **Le rappel de la veille** (`plan-e2.md`, § 8.3). La même porte
 * machine-à-machine que `admin/orders/settlement-reminders` : le
 * `RecomputeGuard` et son jeton, présentés par le Worker sur le cron horaire
 * (`container/worker.ts`).
 *
 * Monté sous `/folie-event` : `/folie-event/admin/reminders/sweep`.
 */
@Controller("admin/reminders/sweep")
@Public()
@UseGuards(RecomputeGuard)
@UseInterceptors(TicketingKeysMissingInterceptor)
export class ReminderSweepController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "balayage appelé par la machine sous RecomputeGuard : `reminded_at` se pose conditionnellement (WHERE reminded_at IS NULL), une inscription n'est rappelée qu'une fois, et l'e-mail a sa clé `fe.reminder:<inscription>` ; oublier un destinataire deux fois ne trouve plus rien, fermer une annonce non plus ; une alerte de salle a sa clé, la cloche n'en garde qu'une",
  )
  @HttpCode(200)
  async sweep(): Promise<FolieEventReminderSweepView> {
    const report = await this.commands.execute<SendRemindersCommand, FolieEventReminderSweepReport>(
      new SendRemindersCommand(),
    );
    const forgottenRecipients = await this.commands.execute<
      ForgetTransferRecipientsCommand,
      number
    >(new ForgetTransferRecipientsCommand());
    const closedListings = await this.commands.execute<CloseEndedListingsCommand, number>(
      new CloseEndedListingsCommand(),
    );
    const spaceAlerts = await this.commands.execute<WarnOfSpacesCommand, number>(
      new WarnOfSpacesCommand(),
    );
    return { ...report, forgottenRecipients, closedListings, spaceAlerts };
  }
}
