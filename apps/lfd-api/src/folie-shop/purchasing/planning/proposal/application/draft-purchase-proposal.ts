import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  CREATED_ID_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { PurchaseOrderDrafter } from "../../../purchase-order/application/purchase-order-drafter.js";
import type { PurchaseOrder } from "../../../purchase-order/domain/entities/purchase-order.js";
import { OrderSeasons } from "../../../purchase-order/domain/ports/order-seasons.js";
import type { SkuStanding } from "../../../shared/domain/orderable-skus.js";
import type { SupplierPack } from "../../../supplier-pack/domain/entities/supplier-pack.js";
import { SupplierPackNotFoundError } from "../../../supplier-pack/domain/errors/supplier-pack-errors.js";
import { SupplierPackRepository } from "../../../supplier-pack/domain/ports/supplier-pack.repository.js";
import { requireSupplier } from "../../../supplier/application/supplier-support.js";
import { SupplierRepository } from "../../../supplier/domain/ports/supplier.repository.js";
import { NothingToBuyError } from "../domain/errors/proposal-errors.js";
import { PlanningLock } from "../domain/ports/planning-lock.js";
import { purchaseGroups, type ProposedOrder } from "../domain/services/purchase-groups.js";
import { PurchaseNeedsBoard } from "./purchase-needs.js";
import { SkuStandingsReader } from "../../../shared/domain/ports/sku-standings.reader.js";

/** Le calcul relit un an de ventes de tous les articles, puis écrit une ligne par article. */
const DRAFT_TIMEOUT_MS = 30_000;

export interface PurchaseProposalPayload {
  /** `null` : les permanents. */
  readonly seasonId: string | null;
  readonly supplierId: string;
  readonly warehouseId: string;
  /** Les articles de la proposition que l'équipe retient. */
  readonly skus: readonly string[];
}

export class DraftPurchaseProposalCommand {
  constructor(
    readonly payload: PurchaseProposalPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Met une commande proposée en **brouillon**, et rend son identifiant
 * (`plan-stock.md`, § 10.3). Les quantités se recalculent ici, au délai et aux
 * cartons du fournisseur choisi : une proposition lue il y a dix minutes a pu
 * être prise par quelqu'un. L'équipe relit, pose les prix et passe la commande.
 *
 * @throws {NothingToBuyError} un autre brouillon couvre déjà tout.
 *
 * @sans-journal l'ouverture de la commande s'inscrit elle-même au journal, ses
 * lignes comprises (`folie_shop_purchase_order.drafted`, `.line_added`).
 */
@CommandHandler(DraftPurchaseProposalCommand)
export class DraftPurchaseProposalHandler implements ICommandHandler<
  DraftPurchaseProposalCommand,
  string
> {
  constructor(
    private readonly board: PurchaseNeedsBoard,
    private readonly suppliers: SupplierRepository,
    private readonly packs: SupplierPackRepository,
    private readonly seasons: OrderSeasons,
    private readonly catalogue: SkuStandingsReader,
    private readonly drafter: PurchaseOrderDrafter,
    private readonly lock: PlanningLock,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ payload, staffUserId, intentKey }: DraftPurchaseProposalCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.purchase-proposal.draft",
        subject: intentSubject("folie-shop-purchase-proposal", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(
          async () => {
            const id = await this.draft(payload);
            await seal(id);
            return id;
          },
          { timeoutMs: DRAFT_TIMEOUT_MS },
        ),
    );
  }

  private async draft(payload: PurchaseProposalPayload): Promise<string> {
    const { seasonId, supplierId, warehouseId, skus } = payload;
    await this.lock.hold();
    // La saison avant le fournisseur : l'ordre est écrit sur `PurchaseOrderRepository`.
    if (seasonId !== null) {
      await this.seasons.openCode(seasonId);
    }
    (await requireSupplier(this.suppliers, supplierId)).assertActive();
    const { needs, packs } = await this.board.of(seasonId, { supplierId, warehouseId });
    const [order] = purchaseGroups(
      needs.filter(({ sku }) => skus.includes(sku)),
      packs,
    );
    if (order === undefined) {
      throw new NothingToBuyError();
    }
    const fill = await this.filler(order);
    return this.drafter.draft({
      ...{ supplierId, seasonId, fill },
      destination: { id: warehouseId, name: order.warehouse?.name ?? null },
      estimatedArrivalOn: null,
      supplierReference: null,
    });
  }

  private async filler(order: ProposedOrder): Promise<(draft: PurchaseOrder) => void> {
    const standings = await this.catalogue.sellabilityOf(order.lines.map(({ sku }) => sku));
    const loaded: { readonly pack: SupplierPack; readonly packCount: number }[] = [];
    for (const { pack, packCount } of order.packs) {
      const found = await this.packs.load(pack.packId);
      if (found === null) {
        throw new SupplierPackNotFoundError(pack.packId);
      }
      loaded.push({ pack: found, packCount });
    }
    return (draft) => this.fill(draft, order, loaded, standings);
  }

  private fill(
    draft: PurchaseOrder,
    { loose }: ProposedOrder,
    packs: readonly { readonly pack: SupplierPack; readonly packCount: number }[],
    standings: ReadonlyMap<string, SkuStanding>,
  ): void {
    const nextItemId = () => this.ids.next();
    for (const { pack, packCount } of packs) {
      draft.addPackLine({ lineId: this.ids.next(), nextItemId, pack, packCount, standings });
    }
    for (const { sku, pieces } of loose) {
      draft.addPieceLine({
        ...{ lineId: this.ids.next(), itemId: this.ids.next() },
        ...{ sku, pieces, standings },
      });
    }
  }
}
