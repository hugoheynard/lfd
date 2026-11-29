import type { Provider, Type } from "@nestjs/common";

import { RecordHandoverAfterTheFactHandler } from "./application/commands/record-handover-after-the-fact.handler.js";
import { AdjustmentBell } from "./application/services/adjustment-bell.js";
import { AccountingAdjustmentLedger } from "./domain/ports/accounting-adjustment.ledger.js";
import { AdminAccountingAdjustmentsController } from "./http/admin-accounting-adjustments.controller.js";
import { PrismaAccountingAdjustmentLedger } from "./infrastructure/prisma-accounting-adjustment.ledger.js";

/**
 * **Les rattrapages de la comptabilité**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 19 à 21) : le geste, sa trace, sa cloche. Le guichet du retrait
 * (`HandoverAdjustmentDesk`) est relié dans `appBootstrap`. À part du
 * module, qui dépasse déjà la taille d'un fichier.
 */
export const ACCOUNTING_ADJUSTMENTS_PROVIDERS: readonly Provider[] = [
  { provide: AccountingAdjustmentLedger, useClass: PrismaAccountingAdjustmentLedger },
  AdjustmentBell,
  RecordHandoverAfterTheFactHandler,
];

export const ACCOUNTING_ADJUSTMENTS_CONTROLLERS: readonly Type[] = [
  AdminAccountingAdjustmentsController,
];
