import type { StaffPermission } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { AfterCommit } from "../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../platform/events/background-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../staff/notifications/domain/ports/staff-notifier.js";

/** L'entrée de la Folie Shop : le stock n'a pas encore d'écran à lui. */
const LINK = "/folie-shop";
const RUNG = "folie-shop-stock-bell";

/** Ceux qui préparent les transferts, et ceux qui répondent de la valeur du stock. */
const STOCK_TEAM: StaffPermission = "folie_shop_stock:write";
const VALUE_HOLDERS: StaffPermission = "folie_shop_stock_value:read";

const SURPLUS_KIND = "folie_shop.stock_promise_released";
const LOSS_KIND = "folie_shop.transfer_loss";

/**
 * **La cloche du stock** (`plan-stock.md`, § 5.3, § 5.7). Elle sonne APRÈS la
 * validation : un constat annulé ne prévient personne. Un envoi qui échoue
 * est journalisé, et ne défait pas le constat. Aucun message ne porte de
 * montant.
 */
@Injectable()
export class StockBell {
  constructor(
    private readonly notifier: StaffNotifier,
    private readonly afterCommit: AfterCommit,
    private readonly work: BackgroundWork,
    private readonly clock: Clock,
  ) {}

  /**
   * Une promesse que le stock ne tient plus, un avis par détenteur.
   *
   * @param cause ce qui l'a constaté, comme l'équipe le dit : « l'inventaire INV-2026-0001 ».
   */
  promiseReleased(
    source: { readonly id: string; readonly cause: string },
    holders: readonly { readonly type: string; readonly id: string; readonly name: string }[],
  ): void {
    this.ring(
      holders.map(({ type, id, name }) => ({
        kind: SURPLUS_KIND,
        subject: `Plus assez de pièces pour ${name}`,
        body: `${capitalized(source.cause)} laisse moins de pièces que promis : la réservation de ${name} est relâchée. Si c'est un transfert, il est revenu au brouillon : corrigez ses lignes, puis préparez-le de nouveau.`,
        link: LINK,
        idempotencyKey: `notification:${SURPLUS_KIND}:${source.id}:${type}:${id}`,
        occurredAt: this.clock.now(),
        audience: STOCK_TEAM,
      })),
    );
  }

  /** Une perte en route au-dessus du seuil : déjà écrite, sans approbation. */
  transferLoss(transfer: {
    readonly id: string;
    readonly reference: string;
    readonly pieces: number;
  }): void {
    this.ring([
      {
        kind: LOSS_KIND,
        subject: `Perte en route : transfert ${transfer.reference}`,
        body: `Le transfert ${transfer.reference} est arrivé avec ${String(transfer.pieces)} pièces en moins. La perte est déjà écrite, sans approbation : vérifiez-la avec l'équipe.`,
        link: LINK,
        idempotencyKey: `notification:${LOSS_KIND}:${transfer.id}`,
        occurredAt: this.clock.now(),
        audience: VALUE_HOLDERS,
      },
    ]);
  }

  private ring(notices: readonly StaffNotice[]): void {
    if (notices.length > 0) {
      this.afterCommit.defer(() => this.work.track(this.notifier.notify(notices), RUNG), RUNG);
    }
  }
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
