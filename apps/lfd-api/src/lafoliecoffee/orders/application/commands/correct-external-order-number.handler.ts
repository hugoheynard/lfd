import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import type { OrderExternalOrderNumber } from "../../domain/entities/order-external-order-number.js";
import { OrderNotFoundError } from "../../domain/errors/order-errors.js";
import { OrderExternalNumberCorrectedEvent } from "../../domain/events/order-external-number-corrected.event.js";
import { AccountOrderEngagementReader } from "../../domain/ports/account-order-engagement.js";
import { ExternalOrderNumberPolicy } from "../../domain/ports/external-order-number-policy.js";
import { ExternalOrderNumberWallReader } from "../../domain/ports/external-order-number-wall.reader.js";
import {
  type ExternalOrderNumberWall,
  OrderExternalOrderNumberRepository,
} from "../../domain/ports/order-external-order-number.repository.js";
import { QuotedOrdersReader } from "../../domain/ports/quoted-orders.reader.js";
import { CorrectExternalOrderNumberCommand } from "./correct-external-order-number.command.js";

/**
 * **Corriger la référence de commande du client** (§ 3) : sous le verrou de la
 * ligne `orders` — celui que prend l'émission de la facture —, relire ce que
 * la comptabilité a engagé, le devis de période qui la porte et le réglage de
 * la société qui commande, juger par l'agrégat, puis écrire et journaliser
 * dans la même transaction. Rejouée, la même référence ne réécrit rien et ne
 * journalise rien. Un client ne verrouille qu'une commande de la société
 * qu'il atteint (§ 3) : ailleurs, `404`, jamais `403`.
 *
 * @throws {OrderNotFoundError} commande inconnue, ou hors du mur du client.
 * @throws {ExternalOrderNumberAlreadyInvoicedError} la commande est facturée ou engagée.
 * @throws {ExternalOrderNumberInPeriodQuoteError} la commande attend son numéro sur un devis.
 * @throws {ExternalOrderNumberNotAcceptedError} une référence posée, réglage décoché.
 * @throws {InvalidExternalOrderNumberError} une référence mal formée.
 */
@CommandHandler(CorrectExternalOrderNumberCommand)
export class CorrectExternalOrderNumberHandler implements ICommandHandler<
  CorrectExternalOrderNumberCommand,
  void
> {
  constructor(
    private readonly orders: OrderExternalOrderNumberRepository,
    private readonly walls: ExternalOrderNumberWallReader,
    private readonly engagement: AccountOrderEngagementReader,
    private readonly quoted: QuotedOrdersReader,
    private readonly policy: ExternalOrderNumberPolicy,
    private readonly durable: DurablePublisher,
    private readonly ids: IdGenerator,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: CorrectExternalOrderNumberCommand): Promise<void> {
    await this.uow.run(async () => {
      const order = await this.orders.lock(command.orderId, await this.wallOf(command));
      if (order === null) {
        throw new OrderNotFoundError(command.orderId);
      }
      const accepted =
        order.companyId === null ? false : await this.policy.acceptsFor(order.companyId);
      const engagement = await this.engagement.engagementOf(order.orderId);
      const quote = await this.quoted.awaitingQuoteOf(order.orderId);
      if (!order.correct(command.externalOrderNumber, accepted, engagement, quote)) {
        return;
      }
      await this.orders.save(order);
      await this.durable.publish(factOf(this.ids.next(), order, command).durableFact());
    });
  }

  /** L'équipe atteint toute commande ; le client, celles de la société qu'il atteint. */
  private async wallOf(
    command: CorrectExternalOrderNumberCommand,
  ): Promise<ExternalOrderNumberWall> {
    if (command.author.kind === "staff") {
      return { kind: "staff" };
    }
    const companyId = await this.walls.companyReachedBy(command.author.userId, command.orderId);
    if (companyId === null) {
      throw new OrderNotFoundError(command.orderId);
    }
    return { kind: "company", companyId };
  }
}

function factOf(
  correctionId: string,
  order: OrderExternalOrderNumber,
  command: CorrectExternalOrderNumberCommand,
): OrderExternalNumberCorrectedEvent {
  return new OrderExternalNumberCorrectedEvent(
    correctionId,
    order.orderId,
    order.orderNumber,
    order.placedByUserId,
    command.author,
    order.before?.value ?? null,
    order.pendingNumber?.value ?? null,
  );
}
