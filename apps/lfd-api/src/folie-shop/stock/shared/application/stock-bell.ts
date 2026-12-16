import type { StaffPermission } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { AfterCommit } from "../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../platform/events/background-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import { TRANSFER_HOLDER_TYPE } from "../../transfer/domain/ports/transfer-reservations.js";

/** Les écrans du stock : un avis ouvre celui où l'on agit. */
const SCREENS = "/folie-shop/stock";
const PREORDERS_SCREEN = `${SCREENS}/precommandes`;
/** Les pertes d'une période : qui ne tient que la valeur du stock n'ouvre pas un transfert. */
const LOSSES_SCREEN = `${SCREENS}/periode`;
const RUNG = "folie-shop-stock-bell";

/** Ceux qui préparent les transferts, et ceux qui répondent de la valeur du stock. */
const STOCK_TEAM: StaffPermission = "folie_shop_stock:write";
const VALUE_HOLDERS: StaffPermission = "folie_shop_stock_value:read";

const SURPLUS_KIND = "folie_shop.stock_promise_released";
const REROUTED_KIND = "folie_shop.order_line_rerouted";
const LOSS_KIND = "folie_shop.transfer_loss";
const OVERPROMISED_KIND = "folie_shop.preorder_overpromised";
const UNSERVED_KIND = "folie_shop.preorder_unserved";

/** Au-delà, la liste des lignes de commande se lit à l'écran, pas dans un avis. */
const NAMED_MAX = 10;

/** Une ligne de commande, et les pièces qu'elle attend. */
interface WaitingLine {
  readonly orderLineRef: string;
  readonly pieces: number;
}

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
   * @param source ce qui l'a constaté, comme l'équipe le dit (« l'inventaire
   *        INV-2026-0001 »), et son écran. Un transfert ouvre le sien.
   */
  promiseReleased(
    source: { readonly id: string; readonly cause: string; readonly link: string },
    holders: readonly {
      readonly type: string;
      readonly id: string;
      readonly name: string;
      readonly reroutedTo?: string;
    }[],
  ): void {
    this.ring(
      holders.map(({ type, id, name, reroutedTo }) => {
        const kind = reroutedTo === undefined ? SURPLUS_KIND : REROUTED_KIND;
        const cause = `${capitalized(source.cause)} laisse moins de pièces que promis`;
        return {
          kind,
          ...(reroutedTo === undefined
            ? {
                subject: `Plus assez de pièces pour ${name}`,
                body: `${cause} : la réservation de ${name} est relâchée. Si c'est un transfert, il est revenu au brouillon : corrigez ses lignes, puis préparez-le de nouveau. Si c'est une commande en ligne, prévenez le client.`,
              }
            : {
                subject: `Commande en ligne réacheminée vers « ${reroutedTo} »`,
                body: `${cause} : ${name}. Rien à faire, sauf prévenir le client s'il devait la retirer en boutique.`,
              }),
          link: type === TRANSFER_HOLDER_TYPE ? `${SCREENS}/transferts/${id}` : source.link,
          idempotencyKey: `notification:${kind}:${source.id}:${type}:${id}`,
          occurredAt: this.clock.now(),
          audience: STOCK_TEAM,
        };
      }),
    );
  }

  /**
   * Un contingent de précommande dépasse ce qui arrive (§ 7.2). La clé porte
   * l'état et le jour : dix gestes qui n'y changent rien ne sonnent qu'une fois.
   */
  preorderOverpromised(found: {
    readonly quota: {
      readonly locationId: string;
      readonly sku: string;
      readonly cap: number;
      readonly warehouseName: string;
    };
    readonly incoming: number;
    readonly touched: readonly WaitingLine[];
    readonly day: string;
  }): void {
    const { quota, incoming, touched, day } = found;
    const { locationId, sku, cap } = quota;
    const clients =
      touched.length === 0
        ? "Aucune précommande n'est touchée pour l'instant"
        : `Ces lignes de commande ne seraient pas servies : ${listed(touched)}`;
    this.ring([
      {
        kind: OVERPROMISED_KIND,
        subject: `Précommandes de « ${sku} » : plus que ce qui arrive`,
        body: `${String(cap)} « ${sku} » sont ouverts en précommande, et ${String(incoming)} arrivent à « ${quota.warehouseName} ». ${clients}. Baissez le contingent, ou commandez des pièces au fournisseur.`,
        link: PREORDERS_SCREEN,
        idempotencyKey: `notification:${OVERPROMISED_KIND}:${locationId}:${sku}:${String(cap)}:${String(incoming)}:${day}`,
        occurredAt: this.clock.now(),
        audience: STOCK_TEAM,
      },
    ]);
  }

  /** Une réception n'a pas pu servir toutes les précommandes d'un article (§ 7.2). */
  preordersUnserved(
    receipt: { readonly id: string; readonly reference: string },
    sku: string,
    waiting: readonly WaitingLine[],
  ): void {
    this.ring([
      {
        kind: UNSERVED_KIND,
        subject: `Précommandes de « ${sku} » encore en attente`,
        body: `Le conteneur ${receipt.reference} est reçu, et il n'a pas suffi à servir ces lignes de commande : ${listed(waiting)}. Elles gardent leur rang pour la prochaine arrivée : prévenez les clients si la date change.`,
        link: PREORDERS_SCREEN,
        idempotencyKey: `notification:${UNSERVED_KIND}:${receipt.id}:${sku}`,
        occurredAt: this.clock.now(),
        audience: STOCK_TEAM,
      },
    ]);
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
        link: LOSSES_SCREEN,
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

function listed(lines: readonly WaitingLine[]): string {
  const named = lines
    .slice(0, NAMED_MAX)
    .map(({ orderLineRef, pieces }) => `« ${orderLineRef} » (${String(pieces)})`);
  const more = lines.length - named.length;
  return more > 0 ? `${named.join(", ")}, et ${String(more)} autres` : named.join(", ");
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
