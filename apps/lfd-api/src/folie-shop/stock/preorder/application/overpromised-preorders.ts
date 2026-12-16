import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { AfterCommit } from "../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../platform/events/background-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { IncomingSupplyReader } from "../../../purchasing/channels/index.js";
import { StockBell } from "../../shared/application/stock-bell.js";
import {
  PreorderReader,
  type OpenPreorderQuota,
  type WaitingOrderLine,
} from "../domain/ports/preorder.reader.js";

const RUNG = "folie-shop-overpromised-preorders";

/**
 * **Un contingent plus grand que ce qui arrive se signale** (`plan-stock.md`,
 * § 7.2), avec les précommandes touchées. Il ne se réduit jamais d'ici : ce
 * sont des clients, et c'est l'équipe qui décide.
 *
 * Le même état ne sonne qu'une fois par jour, quel que soit le nombre de gestes
 * qui y passent.
 */
@Injectable()
export class OverpromisedPreorders {
  constructor(
    private readonly preorders: PreorderReader,
    private readonly supply: IncomingSupplyReader,
    private readonly bell: StockBell,
    private readonly afterCommit: AfterCommit,
    private readonly work: BackgroundWork,
    private readonly clock: Clock,
  ) {}

  /** @param skus absent : tous les contingents ouverts. @returns les contingents signalés. */
  async review(skus?: readonly string[]): Promise<readonly OpenPreorderQuota[]> {
    const open = await this.preorders.open(skus);
    if (open.length === 0) {
      return [];
    }
    const supply = await this.supply.incomingOf([...new Set(open.map(({ sku }) => sku))]);
    const { day } = instantToLocal(this.clock.now());
    return open.filter((quota) => {
      const incoming = (supply.get(quota.sku) ?? [])
        .filter(({ warehouseId }) => warehouseId === quota.warehouseId)
        .reduce((sum, { pieces }) => sum + pieces, 0);
      if (quota.cap <= incoming) {
        return false;
      }
      this.bell.preorderOverpromised({
        ...{ quota, incoming, day },
        touched: beyond(quota.waiting, incoming),
      });
      return true;
    });
  }

  /** La même revue une fois le geste validé : elle voit ce que les achats ont changé pendant lui. */
  reviewAfterCommit(skus: readonly string[]): void {
    this.afterCommit.defer(
      () =>
        this.work.track(
          this.review(skus).then(() => undefined),
          RUNG,
        ),
      RUNG,
    );
  }
}

/** Les précommandes que l'à venir ne couvre plus : les dernières arrivées. */
function beyond(
  waiting: readonly WaitingOrderLine[],
  incoming: number,
): readonly WaitingOrderLine[] {
  let covered = incoming;
  return waiting.filter(({ pieces }) => {
    covered -= pieces;
    return covered < 0;
  });
}
