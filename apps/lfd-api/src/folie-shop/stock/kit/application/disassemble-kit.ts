import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { KitOrder } from "../domain/entities/kit-order.js";
import { KitAssembler, type KitOrderPayload } from "./kit-assembler.js";

export class DisassembleKitCommand {
  constructor(
    readonly payload: KitOrderPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * **Désassemble des kits** (`plan-stock.md`, § 7.5), et rend l'identifiant du
 * document : leur valeur se répartit entre les composants, à leur coût moyen du
 * moment. Une recette archivée sert encore ici.
 *
 * @throws {StockShortageError} un kit manque, est promis, ou est dans un carton.
 */
@CommandHandler(DisassembleKitCommand)
export class DisassembleKitHandler implements ICommandHandler<DisassembleKitCommand, string> {
  constructor(
    private readonly assembler: KitAssembler,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ payload, staffUserId, intentKey }: DisassembleKitCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.kit-order.disassemble",
        subject: intentSubject("folie-shop-kit-order", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const id = await this.assembler.write(payload, staffUserId, (input) =>
            KitOrder.disassemble(input),
          );
          await seal(id);
          return id;
        }),
    );
  }
}
