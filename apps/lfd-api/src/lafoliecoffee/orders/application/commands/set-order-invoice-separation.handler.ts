import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { InHousePayerReader } from "../../../account/domain/ports/in-house-payer.reader.js";
import { OrderNotFoundError } from "../../domain/errors/order-errors.js";
import { OrderInvoiceSeparationChangedEvent } from "../../domain/events/order-invoice-separation-changed.event.js";
import { AccountOrderEngagementReader } from "../../domain/ports/account-order-engagement.js";
import { OrderInvoiceSeparationRepository } from "../../domain/ports/order-invoice-separation.repository.js";
import { PayerCommitmentRequirements } from "../../domain/ports/payer-commitment-requirements.js";
import { QuotedOrdersReader } from "../../domain/ports/quoted-orders.reader.js";
import { readSeparationFacts } from "../services/separation-facts.js";
import { SetOrderInvoiceSeparationCommand } from "./set-order-invoice-separation.command.js";

/**
 * **Facturer à part** : sous les verrous de la commande, de ses compléments et
 * de ses reliquats transformés — ceux que prend l'émission —, relire ce que la
 * comptabilité en a fait, juger par l'agrégat, puis écrire et journaliser dans
 * la même transaction. Rejoué, le même choix ne réécrit rien et ne journalise
 * rien.
 *
 * @throws {OrderNotFoundError} commande inconnue.
 * @throws voir `OrderInvoiceSeparation.separate` et `regroup`.
 */
@CommandHandler(SetOrderInvoiceSeparationCommand)
export class SetOrderInvoiceSeparationHandler implements ICommandHandler<
  SetOrderInvoiceSeparationCommand,
  void
> {
  constructor(
    private readonly separations: OrderInvoiceSeparationRepository,
    private readonly engagement: AccountOrderEngagementReader,
    private readonly quoted: QuotedOrdersReader,
    private readonly requirements: PayerCommitmentRequirements,
    private readonly inHouse: InHousePayerReader,
    private readonly durable: DurablePublisher,
    private readonly ids: IdGenerator,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetOrderInvoiceSeparationCommand): Promise<void> {
    await this.uow.run(async () => {
      const order = await this.separations.lock(command.orderId);
      if (order === null) {
        throw new OrderNotFoundError(command.orderId);
      }
      const { engagement, quoted, requirements, inHouse } = this;
      const facts = await readSeparationFacts({ engagement, quoted, requirements, inHouse }, order);
      if (!(command.separate ? order.separate(facts) : order.regroup(facts))) {
        return;
      }
      await this.separations.save(order);
      await this.durable.publish(
        new OrderInvoiceSeparationChangedEvent(
          this.ids.next(),
          order.orderId,
          order.orderNumber,
          order.placedByUserId,
          command.staffUserId,
          command.separate,
          [...order.pendingMarks.keys()].filter((orderId) => orderId !== order.orderId),
        ).durableFact(),
      );
    });
  }
}
