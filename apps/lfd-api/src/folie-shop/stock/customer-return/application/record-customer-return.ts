import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { StockAnnouncer } from "../../shared/application/stock-announcer.js";
import { CUSTOMER_RETURN_FACTS, CUSTOMER_RETURN_SUBJECT } from "../domain/customer-return-facts.js";
import type { CustomerReturn, JudgedPieces } from "../domain/entities/customer-return.js";
import { CustomerReturnIntake } from "./customer-return-intake.js";

export interface CustomerReturnPayload {
  readonly orderLineRef: string;
  readonly warehouseId: string;
  /** Où les pièces remises en vente sont rangées ; `null` : l'adresse de naissance de l'entrepôt. */
  readonly binId: string | null;
  readonly pieces: readonly JudgedPieces[];
}

export class RecordCustomerReturnCommand {
  constructor(
    readonly payload: CustomerReturnPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * **Enregistre un retour client** contrôlé à l'entrepôt (`plan-stock.md`,
 * § 7.3), et rend son identifiant. Les pièces rentrent à la valeur avec
 * laquelle elles étaient sorties. Le remboursement est à la commande : le stock
 * ne dit que ce qui est rentré.
 *
 * @throws {OrderLineNotSoldError} rien n'est parti pour cette ligne.
 * @throws {MoreReturnedThanSoldError} plus de pièces qu'il n'en reste à rendre.
 */
@CommandHandler(RecordCustomerReturnCommand)
export class RecordCustomerReturnHandler implements ICommandHandler<
  RecordCustomerReturnCommand,
  string
> {
  constructor(
    private readonly intake: CustomerReturnIntake,
    private readonly announcer: StockAnnouncer,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ payload, staffUserId, intentKey }: RecordCustomerReturnCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.customer-return.record",
        subject: intentSubject("folie-shop-customer-return", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const received = await this.intake.take(payload, staffUserId);
          await this.announce(received);
          await seal(received.id);
          return received.id;
        }),
    );
  }

  private announce(received: CustomerReturn): Promise<void> {
    const { reference, orderLineRef, warehouseId, lines } = received.toPersistence();
    return this.announcer.announce({
      type: CUSTOMER_RETURN_FACTS.returned,
      subjectType: CUSTOMER_RETURN_SUBJECT,
      subjectId: received.id,
      payload: {
        ...{ subjectLabel: reference, orderLineRef, warehouseId },
        lines: lines.map(({ sku, verdict, quantity }) => ({
          ...{ sku, returnVerdict: verdict, quantity },
        })),
      },
    });
  }
}
