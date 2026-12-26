import type { SameDayPublicSelection } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import type { Instant } from "../../../platform/context/request-context.js";
import { operationStateAt, reachesAudience } from "../../catalog/domain/operation-access.js";
import { firstPickupDay } from "../../catalog/domain/operation-days.js";
import { staffViewer } from "../../catalog/domain/catalog-viewer.js";
import {
  CatalogOperationsReader,
  type OperationSelection,
} from "../../catalog/domain/ports/catalog-operations.reader.js";
import { CatalogReader } from "../../catalog/domain/ports/catalog.reader.js";
import type { SameDayDoor } from "../domain/same-day-doors.js";

/**
 * **Quels articles cette porte commande-t-elle pour aujourd'hui ?** — la
 * sélection du jour même (décidé par Hugo le 2026-12-26 ;
 * `documentation/limites-de-commande/jour-meme-sur-stock.md`).
 *
 * Une seule réponse, lue par les jours proposés, le reste de la vitrine, la
 * passation et la révision : la boutique ne propose pas aujourd'hui là où la
 * commande serait refusée. Elle ne borne que les particuliers en ligne ; les
 * pros et l'équipe ne la lisent pas.
 */
@Injectable()
export class SameDayArticles {
  constructor(
    private readonly operations: CatalogOperationsReader,
    private readonly catalog: CatalogReader,
  ) {}

  /**
   * Les SKU de vente ouverts aujourd'hui à cette porte ; `null` = tous. Une
   * opération choisie n'ouvre ses articles que tant qu'elle prend des commandes
   * ET que le jour de `at` est un de ses jours de retrait : finie, ses
   * articles sortent d'eux-mêmes.
   */
  async openTo(
    door: SameDayDoor,
    selection: SameDayPublicSelection | null | undefined,
    at: Instant,
  ): Promise<ReadonlySet<string> | null> {
    if (door !== "public_online" || selection === null || selection === undefined) {
      return null;
    }
    const chosen = new Set(selection.operationKeys);
    const operations = chosen.size === 0 ? [] : await this.operations.sellableSelections();
    return new Set([
      ...selection.skus,
      ...operations
        .filter((operation) => chosen.has(operation.key) && sellsToday(operation, at))
        .flatMap((operation) => operation.skus),
    ]);
  }

  /** Les noms de ces articles, pour un refus ; un article sans nom lisible garde son SKU. */
  async namesOf(skus: readonly string[]): Promise<readonly string[]> {
    const items = await this.catalog.listByShopSkus(skus, staffViewer("public"));
    return skus.map((sku) => items.get(sku)?.name ?? sku);
  }
}

/** Les SKU de ce panier qui ne se commandent pas pour aujourd'hui, une fois chacun. */
export function notOpenToday(
  open: ReadonlySet<string> | null,
  skus: readonly string[],
): readonly string[] {
  return open === null ? [] : [...new Set(skus)].filter((sku) => !open.has(sku));
}

function sellsToday(operation: OperationSelection, at: Instant): boolean {
  const today = instantToLocal(at).day;
  return (
    reachesAudience(operation, "public") &&
    operationStateAt(operation, at) === "open" &&
    firstPickupDay(today, [[{ from: operation.pickupFrom, until: operation.pickupUntil }]]) ===
      today
  );
}
