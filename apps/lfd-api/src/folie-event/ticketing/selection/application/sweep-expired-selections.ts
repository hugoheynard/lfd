import { Logger } from "@nestjs/common";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { TicketingKeysUpkeep } from "../../keys/domain/ports/ticketing-keys-upkeep.js";
import { PaymentAbandonment } from "../../purchase/application/payment-abandonment.js";
import { DueSelectionsReader } from "../domain/ports/due-selections.reader.js";
import { SelectionExpiry } from "./selection-expiry.js";

/** Par passage : le cron repasse dans cinq minutes, une transaction par sélection. */
const SWEEP_BATCH = 200;

export interface FolieEventSelectionSweepReport {
  readonly expired: number;
  /** Paiements échus dont l'intention est annulée, places rendues. */
  readonly abandoned: number;
  /** Paiements échus que le prestataire avait encaissés : billets émis. */
  readonly settled: number;
}

export class SweepExpiredSelectionsCommand {}

/**
 * **Le balayage des sélections échues** (`plan-e4.md`, § 5.2) : sur le cron de
 * cinq minutes, chaque sélection ouverte dont l'échéance est passée rend ses
 * places, dans sa propre transaction. Puis chaque sélection en cours de
 * paiement dont l'échéance du paiement est passée voit son intention annulée,
 * HORS transaction, avant de rendre quoi que ce soit ({@link PaymentAbandonment}).
 * Il commence par relire les clés de la billetterie (`plan-cles-des-billets.md`,
 * § 4) : le filet de cinq minutes, et un paiement échu mais encaissé émet des
 * billets. Leur panne n'arrête pas le balayage : les places se rendent sans elles.
 * Rejoué, il ne refait rien : une sélection n'échoit qu'une fois, et une garde
 * ne rend ses places qu'une fois.
 */
@CommandHandler(SweepExpiredSelectionsCommand)
export class SweepExpiredSelectionsHandler implements ICommandHandler<
  SweepExpiredSelectionsCommand,
  FolieEventSelectionSweepReport
> {
  private readonly logger = new Logger(SweepExpiredSelectionsHandler.name);

  constructor(
    private readonly due: DueSelectionsReader,
    private readonly expiry: SelectionExpiry,
    private readonly abandonment: PaymentAbandonment,
    private readonly keys: TicketingKeysUpkeep,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<FolieEventSelectionSweepReport> {
    await this.keys.refresh().catch((error: unknown) => {
      this.logger.error("Les clés de la billetterie n'ont pas pu être relues.", error);
    });
    const at = this.clock.now();
    const expired = await this.expiry.expireAll(await this.due.due(at, SWEEP_BATCH), at);
    const paying = await this.abandonment.abandonAll(await this.due.payingDue(at, SWEEP_BATCH), at);
    return { expired, ...paying };
  }
}
