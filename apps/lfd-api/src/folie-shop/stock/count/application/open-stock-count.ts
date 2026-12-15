import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { CountOpener, type OpenCountPayload } from "./count-opener.js";
import { COUNT_TIMEOUT_MS } from "./count-support.js";

export class OpenStockCountCommand {
  constructor(
    readonly payload: OpenCountPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Ouvre un inventaire, une fois par intention (`plan-stock.md`, § 5.8). */
@CommandHandler(OpenStockCountCommand)
export class OpenStockCountHandler implements ICommandHandler<OpenStockCountCommand, string> {
  constructor(
    private readonly opener: CountOpener,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ payload, staffUserId, intentKey }: OpenStockCountCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.stock-count.open",
        subject: intentSubject("folie-shop-stock-count", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(
          async () => {
            const id = await this.opener.open(payload, staffUserId);
            await seal(id);
            return id;
          },
          { timeoutMs: COUNT_TIMEOUT_MS },
        ),
    );
  }
}
