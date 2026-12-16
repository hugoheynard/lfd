import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { KitOrder } from "../domain/entities/kit-order.js";
import { KitAssembler, type KitOrderPayload } from "./kit-assembler.js";

export class AssembleKitCommand {
  constructor(
    readonly payload: KitOrderPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * **Assemble des kits** à une adresse d'un entrepôt (`plan-stock.md`, § 7.5), et
 * rend l'identifiant du document : leurs composants sortent, les kits entrent,
 * pour exactement la même valeur.
 *
 * @throws {StockShortageError} un composant manque, est promis, ou est dans un carton.
 */
@CommandHandler(AssembleKitCommand)
export class AssembleKitHandler implements ICommandHandler<AssembleKitCommand, string> {
  constructor(
    private readonly assembler: KitAssembler,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ payload, staffUserId, intentKey }: AssembleKitCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.kit-order.assemble",
        subject: intentSubject("folie-shop-kit-order", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const id = await this.assembler.write(payload, staffUserId, (input) =>
            KitOrder.assemble(input),
          );
          await seal(id);
          return id;
        }),
    );
  }
}
