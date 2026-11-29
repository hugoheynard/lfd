import type { SaleUnit } from "@lfd/money";
import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../platform/events/domain-event-publisher.js";
import { BusinessError } from "../../../platform/shared/errors/app-error.js";
import { BinDesk } from "../../channels/delivery/index.js";
import type { ContainerLine, ContainerMark } from "../../domain/entities/order-contents.js";
import type { PackingSheet } from "../../domain/entities/packing-sheet.js";
import { PackingLineNotFoundError } from "../../domain/errors/packing-station-errors.js";
import type { PackingStock } from "../../domain/entities/packing-stock.js";
import type { UndeliveredGoods } from "../../domain/services/undelivered-goods.js";
import {
  citeContainer,
  PackingContainerVoidedEvent,
} from "../../domain/events/packing-container.events.js";
import { PackingStockRepository } from "../../domain/ports/packing-stock.repository.js";
import { citedOrderOf, releaseToStock } from "./container-support.js";

/**
 * **Annuler des contenants** — le geste du poste (K2b, §5.1), extrait de
 * `VoidPackingContainerHandler` pour servir aussi le retrait d'une feuille
 * (plan A1, `documentation/commandes/annulation/plan-a1-retirer-une-commande-inscrite.md`,
 * § 2.2). Un seul geste, deux appelants : le poste en annule un, le retrait
 * les annule tous.
 *
 * Pour chaque contenant : le BAC d'abord chez la livraison (`BinDesk.voidBin`,
 * qui refuse un bac chargé ou une tournée partie), puis le contenant. Ensuite
 * ce qu'ils portaient revient à la réserve, en UNE passe triée par SKU — feuille
 * → bac → réserve, l'ordre des verrous de tous les gestes. 🔴 Par
 * `stock.release`, jamais `giveBack` : celui-là est le retour au fournil, il
 * incrémente `returned` et laisserait les pièces comptées « au bac »
 * (`vitruve` B1).
 *
 * Dans l'unité de travail de l'appelant, sur une feuille qu'il a verrouillée ;
 * il ne la sauve pas — l'appelant peut encore la muter (le retrait la marque).
 *
 * **La commande qui ne partira jamais** ({@link closeUndelivered},
 * `plan-pointage-avant-facture.md`, § 30 S2) suit le même ordre — bacs, puis
 * contenants, puis réserve triée par SKU —, feuille fermée comprise, et rend
 * les pièces (`release`) ou les met de côté (`setAsidePacked`) selon le jour
 * (`UndeliveredGoods`).
 */
@Injectable()
export class PackingContainerVoiding {
  constructor(
    private readonly stocks: PackingStockRepository,
    private readonly desk: BinDesk,
    private readonly events: DomainEventPublisher,
  ) {}

  /** @returns ce qui est revenu à la réserve, une ligne par article. */
  async voidAll(
    sheet: PackingSheet,
    containerIds: readonly string[],
    mark: ContainerMark,
  ): Promise<readonly ContainerLine[]> {
    const released: ContainerLine[] = [];
    for (const containerId of containerIds) {
      const container = sheet.liveContainer(containerId);
      if (container.bin !== null) {
        await this.desk.voidBin(container.bin.binId);
      }
      released.push(...sheet.voidContainer(containerId, mark));
    }
    const bySku = sumBySku(released);
    await releaseToStock(
      this.stocks,
      sheet.serviceDay,
      bySku.map((line) => ({ ...line, unit: sheet.lineToTouch(line.sku).saleUnit })),
    );
    for (const containerId of containerIds) {
      await this.events.publishTraced(
        new PackingContainerVoidedEvent(
          citedOrderOf(sheet),
          citeContainer(sheet.containerList, containerId),
        ),
      );
    }
    return bySku;
  }

  /**
   * Les bacs de livraison vivants de la feuille sont-ils encore à portée de
   * main — aucun chargé, tournée pas partie ? Une vérification sans écriture,
   * par la règle même de l'annulation d'un bac (`BinDesk.assertAtHand`) ; sa
   * tournée reste verrouillée en partage jusqu'à la fin de l'unité de travail.
   * Un refus de la livraison est une réponse (`false`), jamais une panne.
   */
  async binsAtHand(sheet: PackingSheet): Promise<boolean> {
    if (sheet.liveBinIds.length === 0) {
      return true;
    }
    try {
      await this.desk.assertAtHand(sheet.orderId, sheet.liveBinIds);
      return true;
    } catch (refusal) {
      if (refusal instanceof BusinessError) {
        return false;
      }
      throw refusal;
    }
  }

  /**
   * Ferme la feuille d'une commande qui ne partira jamais : ses bacs de
   * livraison annulés chez la livraison, puis ses contenants
   * (`PackingSheet.closeUndelivered`), puis ce qu'ils portaient RENDU à la
   * réserve ou MIS DE CÔTÉ, selon `goods`, en une passe triée par SKU.
   * L'appelant a vérifié {@link binsAtHand} et sauve la feuille.
   *
   * @returns ce que portaient les contenants annulés, une ligne par article.
   */
  async closeUndelivered(
    sheet: PackingSheet,
    mark: ContainerMark,
    goods: UndeliveredGoods,
  ): Promise<readonly ContainerLine[]> {
    const voided = sheet.containerList
      .filter((container) => container.voided === null)
      .map((container) => container.id);
    for (const binId of sheet.liveBinIds) {
      await this.desk.voidBin(binId);
    }
    const units = new Map(sheet.lines.map((line) => [line.sku, line.saleUnit]));
    const bySku = sumBySku(sheet.closeUndelivered(mark.at, mark.by));
    for (const line of [...bySku].sort((a, b) => a.sku.localeCompare(b.sku))) {
      const unit = units.get(line.sku);
      if (unit === undefined) {
        // Une pièce au bac vient toujours d'une ligne du bon (`allocate`).
        throw new PackingLineNotFoundError(line.sku, sheet.reference);
      }
      const stock = await this.stocks.lock(sheet.serviceDay, line.sku);
      settleGoods(stock, goods, line.quantity, unit);
      await this.stocks.save(stock);
    }
    for (const containerId of voided) {
      await this.events.publishTraced(
        new PackingContainerVoidedEvent(
          citedOrderOf(sheet),
          citeContainer(sheet.containerList, containerId),
        ),
      );
    }
    return bySku;
  }
}

/** Les pièces d'une commande qui ne partira jamais : rendues au libre, ou mises de côté. */
function settleGoods(
  stock: PackingStock,
  goods: UndeliveredGoods,
  quantity: number,
  unit: SaleUnit,
): void {
  switch (goods) {
    case "returned_to_stock":
      stock.release(quantity, unit);
      return;
    case "set_aside":
      stock.setAsidePacked(quantity, unit);
      return;
  }
}

function sumBySku(lines: readonly ContainerLine[]): readonly ContainerLine[] {
  const totals = new Map<string, number>();
  for (const line of lines) {
    totals.set(line.sku, (totals.get(line.sku) ?? 0) + line.quantity);
  }
  return [...totals.entries()].map(([sku, quantity]) => ({ sku, quantity }));
}
