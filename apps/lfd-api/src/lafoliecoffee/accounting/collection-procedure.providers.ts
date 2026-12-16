import type { Provider, Type } from "@nestjs/common";

import { AttestBankReturnCheckHandler } from "./application/commands/attest-bank-return-check.handler.js";
import { AttestCollectionBatchHandler } from "./application/commands/attest-collection-batch.handler.js";
import { WithdrawCollectionBatchAttestationHandler } from "./application/commands/withdraw-collection-batch-attestation.handler.js";
import { WithdrawBankReturnCheckHandler } from "./application/commands/withdraw-bank-return-check.handler.js";
import { DeclareCollectionBatchNeverSentHandler } from "./application/commands/declare-collection-batch-never-sent.handler.js";
import { RedoCollectionBatchesHandler } from "./application/commands/redo-collection-batches.handler.js";
import { SendCollectionBatchesHandler } from "./application/commands/send-collection-batches.handler.js";
import { AdminCollectionClosuresController } from "./http/admin-collection-closures.controller.js";
import { GetCollectionProcedureHandler } from "./application/queries/get-collection-procedure.handler.js";
import { ClosureUpcomingInvoices } from "./application/services/closure-upcoming-invoices.js";
import { GetBlockedRevenueHandler } from "./application/queries/get-blocked-revenue.handler.js";
import { ClosureBalanceReading } from "./application/services/closure-balance-reading.js";
import { InvoiceOrderStatesReader } from "./domain/ports/invoice-order-states.reader.js";
import { PrismaInvoiceOrderStatesReader } from "./infrastructure/prisma-invoice-order-states.reader.js";
import { GetClosureInvoicesTableHandler } from "./application/queries/get-closure-invoices-table.handler.js";
import { UpcomingInvoicesCounter } from "./domain/ports/upcoming-invoices.counter.js";
import { PayerNamesReader } from "./domain/ports/payer-names.reader.js";
import { PrismaPayerNamesReader } from "./infrastructure/prisma-payer-names.reader.js";
import { ListCollectionProceduresHandler } from "./application/queries/list-collection-procedures.handler.js";
import { BankReturnCheckRepository } from "./domain/ports/bank-return-check.repository.js";
import { BankReturnChecksReader } from "./domain/ports/bank-return-checks.reader.js";
import { CollectionBatchAttestationRepository } from "./domain/ports/collection-batch-attestation.repository.js";
import { CollectionBatchAttestationsReader } from "./domain/ports/collection-batch-attestations.reader.js";
import { AdminCollectionBatchAttestationsController } from "./http/admin-collection-batch-attestations.controller.js";
import { AdminBankReturnChecksController } from "./http/admin-bank-return-checks.controller.js";
import { AdminCollectionProcedureController } from "./http/admin-collection-procedure.controller.js";
import { AdminCollectionProceduresController } from "./http/admin-collection-procedures.controller.js";
import { PrismaBankReturnCheckRepository } from "./infrastructure/prisma-bank-return-check.repository.js";
import { PrismaBankReturnChecksReader } from "./infrastructure/prisma-bank-return-checks.reader.js";
import { PrismaCollectionBatchAttestationRepository } from "./infrastructure/prisma-collection-batch-attestation.repository.js";
import { PrismaCollectionBatchAttestationsReader } from "./infrastructure/prisma-collection-batch-attestations.reader.js";

/**
 * La lecture d'état de la page « Procédure de prélèvement » (plan
 * `plan-page-procedure-de-prelevement.md`, P2) et, depuis P3, l'attestation
 * « Retours contrôlés » et les attestations du lot qu'elle seule lit. À part du module, qui dépasse déjà
 * la taille d'un fichier. Les autres ports lus sont ceux des cartes des
 * exports, des lots et des retours.
 */
export const COLLECTION_PROCEDURE_PROVIDERS: readonly Provider[] = [
  GetCollectionProcedureHandler,
  ListCollectionProceduresHandler,
  GetClosureInvoicesTableHandler,
  GetBlockedRevenueHandler,
  ClosureBalanceReading,
  { provide: InvoiceOrderStatesReader, useClass: PrismaInvoiceOrderStatesReader },
  { provide: UpcomingInvoicesCounter, useClass: ClosureUpcomingInvoices },
  { provide: PayerNamesReader, useClass: PrismaPayerNamesReader },
  AttestBankReturnCheckHandler,
  WithdrawBankReturnCheckHandler,
  { provide: BankReturnCheckRepository, useClass: PrismaBankReturnCheckRepository },
  { provide: BankReturnChecksReader, useClass: PrismaBankReturnChecksReader },
  SendCollectionBatchesHandler,
  RedoCollectionBatchesHandler,
  DeclareCollectionBatchNeverSentHandler,
  AttestCollectionBatchHandler,
  WithdrawCollectionBatchAttestationHandler,
  {
    provide: CollectionBatchAttestationRepository,
    useClass: PrismaCollectionBatchAttestationRepository,
  },
  { provide: CollectionBatchAttestationsReader, useClass: PrismaCollectionBatchAttestationsReader },
];

export const COLLECTION_PROCEDURE_CONTROLLERS: readonly Type[] = [
  AdminCollectionProcedureController,
  AdminCollectionClosuresController,
  AdminCollectionProceduresController,
  AdminBankReturnChecksController,
  AdminCollectionBatchAttestationsController,
];
