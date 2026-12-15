import { Logger } from "@nestjs/common";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { ProductionDocumentStore } from "../../../../platform/storage/production-document-store.js";
import { Clock } from "../../../../platform/time/clock.js";
import { requireShipment, saveShipment } from "../../shipment/application/shipment-support.js";
import { OrderItemNotFoundError } from "../../shipment/domain/errors/shipment-errors.js";
import { ShipmentRepository } from "../../shipment/domain/ports/shipment.repository.js";
import {
  ShippableItemsHold,
  type ShippableItem,
} from "../../shipment/domain/ports/shippable-items.js";
import { SHIPMENT_FACTS } from "../../shipment/domain/shipment-facts.js";
import { requireSupplier } from "../../supplier/application/supplier-support.js";
import type { Supplier } from "../../supplier/domain/entities/supplier.js";
import { SupplierRepository } from "../../supplier/domain/ports/supplier.repository.js";
import { PackingList } from "../domain/entities/packing-list.js";
import { PackingListLayoutMissingError } from "../domain/errors/packing-list-errors.js";
import { PackingListLayouts } from "../domain/ports/packing-list-layouts.js";
import { PackingListRepository } from "../domain/ports/packing-list.repository.js";
import type { PackingListLayout } from "../domain/value-objects/packing-list-layout.js";
import { PackingListAnalyser, type PackingListSubmission } from "./packing-list-analysis.js";

const logger = new Logger("ImportPackingList");

export class ImportPackingListCommand {
  constructor(
    readonly submission: PackingListSubmission,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

interface ConfirmedImport {
  readonly list: PackingList;
  readonly layout: PackingListLayout;
  readonly supplier: Supplier;
}

/**
 * Confirme une liste de colisage et rend son identifiant (`plan-stock.md`,
 * § 4.4 bis) : elle remplit les lignes du conteneur pour ce fournisseur, garde
 * ses cartons et ses colonnes. Un second import du même fournisseur remplace
 * le premier ; les lignes des autres fournisseurs restent.
 *
 * Le fichier se range avant la transaction : un appel réseau n'y a pas sa
 * place. Si l'écriture échoue, il se retire ici même. Le reste à expédier se
 * relit sous le verrou des commandes : deux conteneurs ne chargent pas les
 * mêmes pièces.
 *
 * @hors-transaction le rangement du fichier au stockage est un appel réseau.
 */
@CommandHandler(ImportPackingListCommand)
export class ImportPackingListHandler implements ICommandHandler<ImportPackingListCommand, string> {
  constructor(
    private readonly analyser: PackingListAnalyser,
    private readonly suppliers: SupplierRepository,
    private readonly shipments: ShipmentRepository,
    private readonly items: ShippableItemsHold,
    private readonly lists: PackingListRepository,
    private readonly layouts: PackingListLayouts,
    private readonly store: ProductionDocumentStore,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: ImportPackingListCommand): Promise<string> {
    const { bytes, ...request } = command.submission;
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.packing-list.import",
        subject: intentSubject("folie-shop-packing-list", request, bytes),
      },
      CREATED_ID_REPLAY,
      (seal) => this.import(command.submission, seal),
    );
  }

  private async import(
    submission: PackingListSubmission,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const confirmed = await this.confirm(submission);
    const { list } = confirmed;
    await this.store.save(list.storageKey, { bytes: submission.bytes, contentType: "text/csv" });
    try {
      await this.uow.run(async () => {
        await this.load(submission, confirmed);
        await seal(list.id);
      });
    } catch (error: unknown) {
      await this.forget(list);
      throw error;
    }
    return list.id;
  }

  /** Tout ce qui peut refuser sans verrou refuse ici, avant qu'un octet parte au stockage. */
  private async confirm(submission: PackingListSubmission): Promise<ConfirmedImport> {
    const { shipmentId, supplierId, fileName } = submission;
    (await requireShipment(this.shipments, shipmentId)).assertContentOpen();
    const supplier = await requireSupplier(this.suppliers, supplierId);
    const { layout, rows } = await this.analyser.analyse(submission);
    if (layout === null) {
      throw new PackingListLayoutMissingError(supplier.name);
    }
    const list = PackingList.confirm({
      id: this.ids.next(),
      shipmentId,
      supplierId,
      fileName,
      importedAt: this.clock.now(),
      rows,
    });
    return { list, layout, supplier };
  }

  private async load(
    submission: PackingListSubmission,
    { list, layout, supplier }: ConfirmedImport,
  ): Promise<void> {
    const announced = list.contents.map(({ item }) => item.orderItemId);
    const held = await this.items.hold(announced, submission.shipmentId);
    const shipment = await requireShipment(this.shipments, submission.shipmentId);
    const replaced = await this.items.carriedFrom(supplier.id, shipment.id);
    shipment.loadList(
      replaced,
      list.contents.map(({ item, pieces }) => ({ item: requireHeld(held, item), pieces })),
    );
    await saveShipment(
      { shipments: this.shipments, journal: this.journal },
      shipment,
      SHIPMENT_FACTS.packingListImported,
      {
        supplierId: supplier.id,
        supplier: supplier.name,
        fileName: submission.fileName,
        cartons: list.toPersistence().cartons.length,
        pieces: list.pieces,
      },
    );
    await this.lists.replaceWith(list);
    await this.layouts.keep(supplier.id, layout);
  }

  private async forget(list: PackingList): Promise<void> {
    await this.store.delete(list.storageKey).catch((cause: unknown) => {
      logger.warn(`Liste de colisage ${list.id} orpheline au stockage : ${String(cause)}`);
    });
  }
}

function requireHeld(
  held: ReadonlyMap<string, ShippableItem>,
  { orderItemId }: ShippableItem,
): ShippableItem {
  const item = held.get(orderItemId);
  if (item === undefined) {
    throw new OrderItemNotFoundError(orderItemId);
  }
  return item;
}
