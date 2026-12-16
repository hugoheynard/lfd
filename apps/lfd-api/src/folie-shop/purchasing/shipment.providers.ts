import type { Provider, Type } from "@nestjs/common";

import { IncomingSupplyReader } from "./channels/incoming-supply.reader.js";
import { ListIncomingSupplyHandler } from "./incoming/application/list-incoming-supply.js";
import { ListItemsToShipHandler } from "./incoming/application/list-items-to-ship.js";
import { IncomingSupplyBoard } from "./incoming/domain/ports/incoming-supply-board.js";
import { AdminIncomingSupplyController } from "./incoming/http/admin-incoming-supply.controller.js";
import {
  PrismaIncomingSupplyBoard,
  PrismaIncomingSupplyReader,
} from "./incoming/infrastructure/prisma-incoming-supply.js";
import { AddLandedCostHandler } from "./landed-cost/application/add-landed-cost.js";
import { AddLateLandedCostHandler } from "./landed-cost/application/add-late-landed-cost.js";
import { GetLandedCostsHandler } from "./landed-cost/application/get-landed-costs.js";
import { ReverseLateLandedCostHandler } from "./landed-cost/application/reverse-late-landed-cost.js";
import { WithdrawLandedCostHandler } from "./landed-cost/application/withdraw-landed-cost.js";
import { LandedCostsReader } from "./landed-cost/domain/ports/landed-costs.reader.js";
import { LandedCostsRepository } from "./landed-cost/domain/ports/landed-costs.repository.js";
import { AdminLandedCostsController } from "./landed-cost/http/admin-landed-costs.controller.js";
import { PrismaLandedCostsReader } from "./landed-cost/infrastructure/prisma-landed-costs.reader.js";
import { PrismaLandedCostsRepository } from "./landed-cost/infrastructure/prisma-landed-costs.repository.js";
import { GetPackingListFileHandler } from "./packing-list/application/get-packing-list-file.js";
import { ImportPackingListHandler } from "./packing-list/application/import-packing-list.js";
import { PackingListAnalyser } from "./packing-list/application/packing-list-analysis.js";
import { PreviewPackingListHandler } from "./packing-list/application/preview-packing-list.js";
import { PackingListDocumentReader } from "./packing-list/domain/ports/packing-list-document.reader.js";
import { PackingListFilesReader } from "./packing-list/domain/ports/packing-list-files.reader.js";
import { PackingListLayouts } from "./packing-list/domain/ports/packing-list-layouts.js";
import { PackingListRepository } from "./packing-list/domain/ports/packing-list.repository.js";
import { AdminPackingListsController } from "./packing-list/http/admin-packing-lists.controller.js";
import { CsvPackingListDocumentReader } from "./packing-list/infrastructure/documents/csv-packing-list-document.reader.js";
import { SniffedPackingListDocumentReader } from "./packing-list/infrastructure/documents/sniffed-packing-list-document.reader.js";
import { XlsxPackingListDocumentReader } from "./packing-list/infrastructure/documents/xlsx-packing-list-document.reader.js";
import { PrismaPackingListFilesReader } from "./packing-list/infrastructure/prisma-packing-list-files.reader.js";
import { PrismaPackingListLayouts } from "./packing-list/infrastructure/prisma-packing-list-layouts.js";
import { PrismaPackingListRepository } from "./packing-list/infrastructure/prisma-packing-list.repository.js";
import { CancelShipmentHandler } from "./shipment/application/cancel-shipment.js";
import { ChangeShipmentDestinationHandler } from "./shipment/application/change-shipment-destination.js";
import { ChangeShipmentDetailsHandler } from "./shipment/application/change-shipment-details.js";
import { ChangeShipmentEtaHandler } from "./shipment/application/change-shipment-eta.js";
import { DeclareShipmentLostHandler } from "./shipment/application/declare-shipment-lost.js";
import { GetShipmentHandler } from "./shipment/application/get-shipment.js";
import { ListShipmentsHandler } from "./shipment/application/list-shipments.js";
import { PlanShipmentHandler } from "./shipment/application/plan-shipment.js";
import { RecordShipmentArrivalHandler } from "./shipment/application/record-shipment-arrival.js";
import { RecordShipmentDepartureHandler } from "./shipment/application/record-shipment-departure.js";
import { RemoveShipmentLineHandler } from "./shipment/application/remove-shipment-line.js";
import { SetShipmentLineHandler } from "./shipment/application/set-shipment-line.js";
import { SweepLateShipmentsHandler } from "./shipment/application/sweep-late-shipments.js";
import { SweepLateTransfersHandler } from "./shipment/application/sweep-late-transfers.js";
import { LateShipments } from "./shipment/domain/ports/late-shipments.js";
import { ShipmentReader } from "./shipment/domain/ports/shipment.reader.js";
import { ShipmentRepository } from "./shipment/domain/ports/shipment.repository.js";
import {
  ShippableItemsHold,
  ShippableItemsReader,
} from "./shipment/domain/ports/shippable-items.js";
import { AdminShipmentsController } from "./shipment/http/admin-shipments.controller.js";
import { ShipmentLatenessSweepController } from "./shipment/http/shipment-lateness-sweep.controller.js";
import { PrismaLateShipments } from "./shipment/infrastructure/prisma-late-shipments.js";
import { PrismaShipmentReader } from "./shipment/infrastructure/prisma-shipment.reader.js";
import { PrismaShipmentRepository } from "./shipment/infrastructure/prisma-shipment.repository.js";
import {
  PrismaShippableItemsHold,
  PrismaShippableItemsReader,
} from "./shipment/infrastructure/prisma-shippable-items.js";

export const SHIPMENT_CONTROLLERS: readonly Type[] = [
  AdminShipmentsController,
  ShipmentLatenessSweepController,
  AdminLandedCostsController,
  AdminPackingListsController,
  AdminIncomingSupplyController,
];

/**
 * **Les conteneurs, câblés** (`documentation/folie-shop/plan-stock.md`,
 * § 4.4, § 4.4 bis, § 4.5, § 5.5) : leurs frais d'approche, leurs listes de
 * colisage et l'à venir. À part du module, qui resterait sinon au-delà de la
 * taille d'un fichier.
 */
export const SHIPMENT_PROVIDERS: readonly Provider[] = [
  { provide: ShipmentRepository, useClass: PrismaShipmentRepository },
  { provide: ShipmentReader, useClass: PrismaShipmentReader },
  { provide: ShippableItemsReader, useClass: PrismaShippableItemsReader },
  { provide: ShippableItemsHold, useClass: PrismaShippableItemsHold },
  { provide: LateShipments, useClass: PrismaLateShipments },
  PlanShipmentHandler,
  ChangeShipmentDetailsHandler,
  ChangeShipmentDestinationHandler,
  ChangeShipmentEtaHandler,
  SetShipmentLineHandler,
  RemoveShipmentLineHandler,
  RecordShipmentDepartureHandler,
  RecordShipmentArrivalHandler,
  CancelShipmentHandler,
  DeclareShipmentLostHandler,
  ListShipmentsHandler,
  GetShipmentHandler,
  SweepLateShipmentsHandler,
  SweepLateTransfersHandler,
  { provide: LandedCostsRepository, useClass: PrismaLandedCostsRepository },
  { provide: LandedCostsReader, useClass: PrismaLandedCostsReader },
  AddLandedCostHandler,
  AddLateLandedCostHandler,
  ReverseLateLandedCostHandler,
  WithdrawLandedCostHandler,
  GetLandedCostsHandler,
  { provide: PackingListRepository, useClass: PrismaPackingListRepository },
  { provide: PackingListLayouts, useClass: PrismaPackingListLayouts },
  { provide: PackingListFilesReader, useClass: PrismaPackingListFilesReader },
  CsvPackingListDocumentReader,
  XlsxPackingListDocumentReader,
  { provide: PackingListDocumentReader, useClass: SniffedPackingListDocumentReader },
  PackingListAnalyser,
  PreviewPackingListHandler,
  ImportPackingListHandler,
  GetPackingListFileHandler,
  { provide: IncomingSupplyReader, useClass: PrismaIncomingSupplyReader },
  { provide: IncomingSupplyBoard, useClass: PrismaIncomingSupplyBoard },
  ListIncomingSupplyHandler,
  ListItemsToShipHandler,
];
