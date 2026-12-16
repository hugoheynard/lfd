import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { CountOpener } from "../../count/application/count-opener.js";
import { COUNT_TIMEOUT_MS } from "../../count/application/count-support.js";
import { StockGestureLock } from "../../shared/domain/ports/stock-gesture-lock.js";
import { NothingToCountError } from "../domain/errors/cycle-count-errors.js";
import { CycleCountBoard } from "./cycle-count-board.js";

export interface CycleCountPayload {
  readonly warehouseId: string;
  /** Les articles de la liste que l'équipe a sous les yeux. */
  readonly skus: readonly string[];
}

export class OpenCycleCountCommand {
  constructor(
    readonly payload: CycleCountPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ouvre l'inventaire des articles de la liste du jour (`plan-stock.md`,
 * § 10.4), et rend son identifiant. Un article qui n'est plus à compter — un
 * autre inventaire vient de s'ouvrir sur lui — n'y entre pas : deux personnes
 * ne comptent pas la même étagère.
 *
 * @throws {NothingToCountError} il n'en reste aucun.
 *
 * @sans-journal l'ouverture de l'inventaire s'inscrit elle-même au journal
 * (`folie_shop_stock_count.opened`).
 */
@CommandHandler(OpenCycleCountCommand)
export class OpenCycleCountHandler implements ICommandHandler<OpenCycleCountCommand, string> {
  constructor(
    private readonly board: CycleCountBoard,
    private readonly opener: CountOpener,
    private readonly lock: StockGestureLock,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ payload, staffUserId, intentKey }: OpenCycleCountCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.cycle-count.open",
        subject: intentSubject("folie-shop-cycle-count", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(
          async () => {
            const id = await this.open(payload, staffUserId);
            await seal(id);
            return id;
          },
          { timeoutMs: COUNT_TIMEOUT_MS },
        ),
    );
  }

  private async open({ warehouseId, skus }: CycleCountPayload, by: string): Promise<string> {
    await this.lock.hold(`cycle_count.${warehouseId}`);
    const { warehouse, items } = await this.board.of(warehouseId);
    const due = items.map(({ sku }) => sku).filter((sku) => skus.includes(sku));
    if (due.length === 0) {
      throw new NothingToCountError(warehouse.name);
    }
    return this.opener.open({ locationId: warehouseId, scope: { kind: "items", skus: due } }, by);
  }
}
