import type { Provider, Type } from "@nestjs/common";

import { PointOrdersHandler } from "./application/commands/point-orders.handler.js";
import { RecordHandoverAfterTheFactHandler } from "./application/commands/record-handover-after-the-fact.handler.js";
import { ResolveStopAfterTheFactHandler } from "./application/commands/resolve-stop-after-the-fact.handler.js";
import { RetractPointageHandler } from "./application/commands/retract-pointage.handler.js";
import { SetPointageHoldHandler } from "./application/commands/set-pointage-hold.handler.js";
import { DropPointageOnBillingSettled } from "./application/handlers/drop-pointage-on-billing-settled.handler.js";
import { GetFlowRateHandler } from "./application/queries/get-flow-rate.handler.js";
import { GetPointageClosurePayerHandler } from "./application/queries/get-pointage-closure-payer.handler.js";
import { GetPointageHoldHandler } from "./application/queries/get-pointage-hold.handler.js";
import { ListOpenStopsHandler } from "./application/queries/list-open-stops.handler.js";
import { ListPointageClosuresHandler } from "./application/queries/list-pointage-closures.handler.js";
import { AdjustmentBell } from "./application/services/adjustment-bell.js";
import { ClosureBoardSource } from "./application/services/closure-board-source.js";
import { PointageFall } from "./application/services/pointage-fall.js";
import { AccountingAdjustmentLedger } from "./domain/ports/accounting-adjustment.ledger.js";
import { ClosureBoardReader } from "./domain/ports/closure-board.reader.js";
import { FlowRateReader } from "./domain/ports/flow-rate.reader.js";
import { LivePointagesReader } from "./domain/ports/live-pointages.reader.js";
import { OrderPointageRepository } from "./domain/ports/order-pointage.repository.js";
import { PointableOrdersReader } from "./domain/ports/pointable-orders.reader.js";
import { PointageHoldReader, PointageHoldWriter } from "./domain/ports/pointage-hold.store.js";
import { PointageReader } from "./domain/ports/pointage.reader.js";
import { AdminAccountingAdjustmentsController } from "./http/admin-accounting-adjustments.controller.js";
import { AdminAccountingPointageController } from "./http/admin-accounting-pointage.controller.js";
import { AdminPointageHoldController } from "./http/admin-pointage-hold.controller.js";
import { PrismaAccountingAdjustmentLedger } from "./infrastructure/prisma-accounting-adjustment.ledger.js";
import { PrismaClosureBoardReader } from "./infrastructure/prisma-closure-board.reader.js";
import { PrismaFlowRateReader } from "./infrastructure/prisma-flow-rate.reader.js";
import { PrismaOrderPointageRepository } from "./infrastructure/prisma-order-pointage.repository.js";
import { PrismaPointageHoldStore } from "./infrastructure/prisma-pointage-hold.store.js";
import { PrismaPointageReader } from "./infrastructure/prisma-pointage.reader.js";

/**
 * **Les rattrapages de la comptabilité**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 19 à 23) : les gestes, leur trace, leur cloche, et le taux de commandes
 * sans rattrapage. Les guichets du retrait (`HandoverAdjustmentDesk`) et de
 * la livraison (`StopAdjustmentDesk`, `OpenStopsReader`,
 * `OpenStopOrdersReader`) sont reliés dans `appBootstrap`. À part du module, qui
 * dépasse déjà la taille d'un fichier.
 *
 * Le pointage (§ 27 et § 28) y vit aussi : la vue par clôture, pointer et
 * dépointer, le réglage qui retient la facture, la chute d'un pointage, et
 * `PointageReader` — ce que l'émission de la facture lit.
 */
export const ACCOUNTING_ADJUSTMENTS_PROVIDERS: readonly Provider[] = [
  { provide: AccountingAdjustmentLedger, useClass: PrismaAccountingAdjustmentLedger },
  { provide: FlowRateReader, useClass: PrismaFlowRateReader },
  AdjustmentBell,
  RecordHandoverAfterTheFactHandler,
  ResolveStopAfterTheFactHandler,
  ListOpenStopsHandler,
  GetFlowRateHandler,
  PrismaPointageHoldStore,
  { provide: PointageHoldReader, useExisting: PrismaPointageHoldStore },
  { provide: PointageHoldWriter, useExisting: PrismaPointageHoldStore },
  PrismaPointageReader,
  { provide: PointageReader, useExisting: PrismaPointageReader },
  { provide: LivePointagesReader, useExisting: PrismaPointageReader },
  PrismaClosureBoardReader,
  { provide: ClosureBoardReader, useExisting: PrismaClosureBoardReader },
  { provide: PointableOrdersReader, useExisting: PrismaClosureBoardReader },
  { provide: OrderPointageRepository, useClass: PrismaOrderPointageRepository },
  PointageFall,
  ClosureBoardSource,
  PointOrdersHandler,
  RetractPointageHandler,
  SetPointageHoldHandler,
  GetPointageHoldHandler,
  ListPointageClosuresHandler,
  GetPointageClosurePayerHandler,
  DropPointageOnBillingSettled,
];

export const ACCOUNTING_ADJUSTMENTS_CONTROLLERS: readonly Type[] = [
  AdminAccountingAdjustmentsController,
  AdminAccountingPointageController,
  AdminPointageHoldController,
];
