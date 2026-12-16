import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import type { PreorderQuota } from "../domain/entities/preorder-quota.js";
import type { Preorder } from "../domain/entities/preorder.js";
import { PreorderBook } from "../domain/ports/preorder-book.js";

/** Un contingent : un article, à un emplacement en ligne. */
export interface QuotaKey {
  readonly locationId: string;
  readonly sku: string;
}

/**
 * **Rendre la place d'une précommande**, sous le verrou de son contingent. Les
 * gestes y passent dans une unité de travail. Commun à la pose, à la relâche,
 * au balayage et à la réception.
 */
@Injectable()
export class PreorderReleases {
  constructor(
    private readonly book: PreorderBook,
    private readonly clock: Clock,
  ) {}

  /** Relâche ce que ces lignes attendent encore, contingent par contingent, dans l'ordre des SKU. */
  async releaseLines(orderLineRefs: readonly string[]): Promise<void> {
    const waiting: Preorder[] = [];
    for (const ref of orderLineRefs) {
      const preorder = await this.book.waitingFor(ref);
      if (preorder !== null) {
        waiting.push(preorder);
      }
    }
    const refs = new Set(orderLineRefs);
    for (const { locationId, sku } of quotasOf(waiting)) {
      const quota = await this.book.hold(locationId, sku);
      // Relues sous le verrou : une réception a pu en servir une entre-temps.
      const still = (await this.book.waitingAt(locationId, sku)).filter(({ orderLineRef }) =>
        refs.has(orderLineRef),
      );
      if (quota === null || still.length === 0) {
        continue;
      }
      for (const preorder of still) {
        quota.giveBack(preorder.release(this.clock.now()));
        await this.book.update(preorder);
      }
      await this.book.save(quota);
    }
  }

  /**
   * Fait expirer les précommandes échues de ces contingents, verrouillés
   * ensemble dans l'ordre des SKU.
   */
  async settleDueAt(quotas: readonly QuotaKey[]): Promise<void> {
    for (const { locationId, sku } of quotasOf(quotas)) {
      const quota = await this.book.hold(locationId, sku);
      if (quota !== null) {
        await this.settleDue(quota);
        await this.book.save(quota);
      }
    }
  }

  /**
   * Fait expirer les précommandes échues d'un contingent déjà verrouillé, et
   * rend celles qui attendent encore. L'appelant enregistre le contingent.
   */
  async settleDue(quota: PreorderQuota): Promise<{
    readonly waiting: readonly Preorder[];
    readonly expired: number;
  }> {
    const now = this.clock.now();
    const all = await this.book.waitingAt(quota.locationId, quota.sku);
    const due = all.filter((preorder) => preorder.isDue(now));
    for (const preorder of due) {
      quota.giveBack(preorder.expire(now));
      await this.book.update(preorder);
    }
    return { waiting: all.filter((preorder) => preorder.state === "live"), expired: due.length };
  }
}

/** Les contingents, une fois chacun, dans l'ordre de leurs verrous. */
function quotasOf(quotas: readonly QuotaKey[]): readonly QuotaKey[] {
  const keys = new Map(
    quotas.map(({ locationId, sku }) => [`${sku}\u0000${locationId}`, { locationId, sku }]),
  );
  return [...keys].sort(([a], [b]) => compareCodes(a, b)).map(([, key]) => key);
}
