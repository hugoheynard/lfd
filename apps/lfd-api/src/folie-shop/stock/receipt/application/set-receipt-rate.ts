import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import { RECEIPT_FACTS } from "../domain/receipt-facts.js";
import { ExchangeRate } from "../domain/value-objects/exchange-rate.js";
import { mutateReceipt } from "./receipt-support.js";

export class SetReceiptRateCommand {
  constructor(
    readonly receiptId: string,
    readonly currencyCode: string,
    /** Combien d'unités de la devise valent un euro, en décimal : `1.0832`. */
    readonly perEuro: string,
    readonly ratedOn: string,
    readonly source: string,
  ) {}
}

/**
 * Fixe le taux d'une devise pour cette réception, avec son jour et sa source
 * (`plan-stock.md`, § 4.6). Il se corrige jusqu'à la validation, qui s'en sert
 * et le fige. Le journal dit la devise, jamais le taux.
 */
@CommandHandler(SetReceiptRateCommand)
export class SetReceiptRateHandler implements ICommandHandler<SetReceiptRateCommand, void> {
  constructor(
    private readonly receipts: ReceiptRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: SetReceiptRateCommand): Promise<void> {
    const rate = ExchangeRate.of({
      currencyCode: command.currencyCode,
      perEuro: command.perEuro,
      ratedOn: command.ratedOn,
      source: command.source,
      today: instantToLocal(this.clock.now()).day,
    });
    await mutateReceipt(
      { receipts: this.receipts, journal: this.journal, uow: this.uow },
      command.receiptId,
      RECEIPT_FACTS.rateSet,
      (receipt) => (receipt.setRate(rate) ? { currencyCode: rate.currencyCode } : null),
    );
  }
}
