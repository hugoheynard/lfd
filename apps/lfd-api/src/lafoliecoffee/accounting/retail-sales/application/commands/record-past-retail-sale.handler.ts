import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { OrderInvoicingLock } from "../../../domain/ports/order-invoicing-lock.js";
import { RetailSaleOrderNotFoundError } from "../../domain/errors/retail-sale-errors.js";
import { RetailOrderReader } from "../../domain/ports/retail-order.reader.js";
import { RetailSaleRepository } from "../../domain/ports/retail-sale.repository.js";
import { RetailSalesStartRepository } from "../../domain/ports/retail-sales-start.repository.js";
import { PastRetailSaleEligibility } from "../services/past-retail-sale-eligibility.js";
import { RetailSaleRecorder } from "../services/retail-sale-recorder.js";
import { RecordPastRetailSaleCommand } from "./record-past-retail-sale.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const RECORD_PAST_GESTURE = "accounting.record-past-retail-sale";

/**
 * **« Enregistrer la vente passée »** : la vente d'une commande passée avant la
 * date de départ (décidé par Hugo le 2026-12-22). Sous le verrou de la commande,
 * jugée comme toute vente sauf la date, puis écrite par {@link RetailSaleRecorder}.
 * Un refus lève et défait tout : rien n'entre dans la file des ventes à reprendre.
 *
 * @throws {RetailSaleOrderNotFoundError}
 * @throws {BusinessError} le premier refus de {@link PastRetailSaleEligibility}.
 */
@CommandHandler(RecordPastRetailSaleCommand)
export class RecordPastRetailSaleHandler implements ICommandHandler<
  RecordPastRetailSaleCommand,
  void
> {
  constructor(
    private readonly lock: OrderInvoicingLock,
    private readonly orders: RetailOrderReader,
    private readonly sales: RetailSaleRepository,
    private readonly starts: RetailSalesStartRepository,
    private readonly eligibility: PastRetailSaleEligibility,
    private readonly recorder: RetailSaleRecorder,
    private readonly intents: OncePerIntent,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RecordPastRetailSaleCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: RECORD_PAST_GESTURE,
        subject: intentSubject(command.orderId),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          await this.record(command);
          await seal();
        }),
    );
  }

  private async record({ orderId, staffId }: RecordPastRetailSaleCommand): Promise<void> {
    await this.lock.lock(orderId);
    const order = await this.orders.orderOf(orderId);
    if (order === null) {
      throw new RetailSaleOrderNotFoundError(orderId);
    }
    const { sale, money } = await this.eligibility.judge({
      order,
      alreadyRecorded: (await this.sales.load(orderId)) !== null,
      startOf: (legalEntityId) => this.starts.loadForSale(legalEntityId),
      staffId,
    });
    await this.recorder.enter(order, sale, money);
  }
}
