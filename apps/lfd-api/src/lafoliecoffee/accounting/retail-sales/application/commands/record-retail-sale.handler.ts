import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { RetailSaleRecorder } from "../services/retail-sale-recorder.js";
import { RecordRetailSaleCommand } from "./record-retail-sale.command.js";

/**
 * Le passage que les faits durables réveillent. Rejouable : la règle et ses
 * refus rangés vivent dans {@link RetailSaleRecorder}.
 */
@CommandHandler(RecordRetailSaleCommand)
export class RecordRetailSaleHandler implements ICommandHandler<RecordRetailSaleCommand, void> {
  constructor(private readonly recorder: RetailSaleRecorder) {}

  async execute(command: RecordRetailSaleCommand): Promise<void> {
    await this.recorder.record(command.orderId);
  }
}
