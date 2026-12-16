import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { ActiveWarehousesReader } from "../../../stock/channels/index.js";
import { OrderSeasons } from "../domain/ports/order-seasons.js";
import { PurchaseOrderDrafter } from "./purchase-order-drafter.js";

export interface DraftPurchaseOrderPayload {
  readonly supplierId: string;
  readonly destinationLocationId: string;
  /** `null` : le jour du brouillon plus les délais du fournisseur. */
  readonly estimatedArrivalOn: string | null;
  readonly supplierReference: string | null;
  /** La saison qu'elle sert ; absente ou `null` : aucune. */
  readonly seasonId?: string | null | undefined;
}

export class DraftPurchaseOrderCommand {
  constructor(
    readonly payload: DraftPurchaseOrderPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Commence une commande fournisseur et rend son identifiant
 * (`plan-stock.md`, § 4.3). Le fournisseur est en service ; la destination
 * est un entrepôt en service, lu par la porte du stock. La référence prend le
 * numéro suivant de l'année de Paris, dans la transaction de l'écriture ; le
 * double clic est tenu par la clé d'intention.
 */
@CommandHandler(DraftPurchaseOrderCommand)
export class DraftPurchaseOrderHandler implements ICommandHandler<
  DraftPurchaseOrderCommand,
  string
> {
  constructor(
    private readonly drafter: PurchaseOrderDrafter,
    private readonly warehouses: ActiveWarehousesReader,
    private readonly seasons: OrderSeasons,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DraftPurchaseOrderCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.purchase-order.draft",
        subject: intentSubject("folie-shop-purchase-order", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.draft(command.payload, seal),
    );
  }

  private async draft(
    payload: DraftPurchaseOrderPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const {
      destinationLocationId: id,
      supplierId,
      supplierReference,
      estimatedArrivalOn,
    } = payload;
    const names = await this.warehouses.namesOf([id]);
    const seasonId = payload.seasonId ?? null;
    return this.uow.run(async () => {
      if (seasonId !== null) {
        await this.seasons.openCode(seasonId);
      }
      const orderId = await this.drafter.draft({
        ...{ supplierId, supplierReference, estimatedArrivalOn, seasonId },
        destination: { id, name: names.get(id) ?? null },
      });
      await seal(orderId);
      return orderId;
    });
  }
}
