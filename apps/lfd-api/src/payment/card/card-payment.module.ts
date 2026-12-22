import { Global, Module } from "@nestjs/common";

import { BlockCardPayments } from "./application/block-card-payments.js";
import { CardAccountChoice } from "./application/card-account-choice.js";
import { CardCustomerResolution } from "./application/card-customer-resolution.js";
import { LinkCardAccountEntityHandler } from "./application/commands/link-card-account-entity.handler.js";
import { IssueCardRefundHandler } from "./application/commands/issue-card-refund.handler.js";
import { RecordProviderEventHandler } from "./application/commands/record-provider-event.handler.js";
import { ReplayFirstPaymentsHandler } from "./application/commands/replay-first-payments.handler.js";
import { RetryCardRefundHandler } from "./application/commands/retry-card-refund.handler.js";
import { SettleCardRefundElsewhereHandler } from "./application/commands/settle-card-refund-elsewhere.handler.js";
import { SweepCardRefundsHandler } from "./application/commands/sweep-card-refunds.handler.js";
import { SweepPendingCardPaymentsHandler } from "./application/commands/sweep-pending-card-payments.handler.js";
import { SweepIntentRelabelsHandler } from "./application/commands/sweep-intent-relabels.handler.js";
import { BlockCardPaymentLabels } from "./application/labels/block-card-payment-labels.js";
import { IntentRelabelPoster } from "./application/labels/intent-relabel-poster.js";
import { IntentOutcomeRecorder } from "./application/intent-outcome-recorder.js";
import { ProviderPaymentResolver } from "./application/provider-payment-resolver.js";
import { GetCardPublishableKeyHandler } from "./application/queries/get-card-publishable-key.handler.js";
import { BlockCardRefunds } from "./application/refunds/block-card-refunds.js";
import { CardRefundBell } from "./application/refunds/card-refund-bell.js";
import {
  BusCardRefundDispatch,
  CardRefundDispatch,
} from "./application/refunds/card-refund-dispatch.js";
import { CardRefundEffectsWriter } from "./application/refunds/card-refund-effects.js";
import { CardRefundIssuancePreparation } from "./application/refunds/card-refund-issuance-preparation.js";
import { CardRefundIssuanceRecorder } from "./application/refunds/card-refund-issuance-recorder.js";
import { CardRefundObservation } from "./application/refunds/card-refund-observation.js";
import { CardRefundOutcomes } from "./application/refunds/card-refund-outcomes.js";
import { CardRefundRetrier } from "./application/refunds/card-refund-retrier.js";
import { CardRefundScope } from "./application/refunds/card-refund-scope.js";
import { CardPayments } from "../channels/requests/card-payments.js";
import { CardPaymentLabels } from "../channels/requests/card-payment-labels.js";
import { CardRefunds } from "../channels/requests/card-refunds.js";
import { CardSettlementReader } from "../channels/requests/card-settlement.reader.js";
import { SucceededCardRefundsReader } from "../channels/requests/succeeded-card-refunds.reader.js";
import { CardAccountEntitiesRepository } from "./domain/ports/card-account-entities.repository.js";
import { ListCardAccountsHandler } from "./application/queries/list-card-accounts.handler.js";
import { EntityCardAccountsReader } from "./domain/ports/entity-card-accounts.reader.js";
import { CardCustomerReader } from "./domain/ports/card-customer.reader.js";
import { CardCustomerRecorder } from "./domain/ports/card-customer.recorder.js";
import { CardPaymentRepository } from "./domain/ports/card-payment.repository.js";
import { CardProviders } from "./domain/ports/card-providers.js";
import { SubjectCardAccountsReader } from "./domain/ports/subject-card-accounts.reader.js";
import { CardRefundLedgerRepository } from "./domain/ports/card-refund-ledger.repository.js";
import { CardRefundRequestLease } from "./domain/ports/card-refund-request.lease.js";
import { CardRefundRequestRepository } from "./domain/ports/card-refund-request.repository.js";
import { CardRefundSweepReader } from "./domain/ports/card-refund-sweep.reader.js";
import { IntentRelabelQueue } from "./domain/ports/intent-relabel-queue.reader.js";
import { IntentRelabelRepository } from "./domain/ports/intent-relabel.repository.js";
import { PendingCardPaymentsReader } from "./domain/ports/pending-card-payments.reader.js";
import { TakeoverReader } from "./domain/ports/takeover.reader.js";
import { AdminCardAccountEntitiesController } from "./http/admin-card-account-entities.controller.js";
import { AdminCardRefundsController } from "./http/admin-card-refunds.controller.js";
import { CardPaymentsWebhookController } from "./http/card-payments-webhook.controller.js";
import { CardRefundSweepController } from "./http/card-refund-sweep.controller.js";
import { IntentRelabelSweepController } from "./http/intent-relabel-sweep.controller.js";
import { PendingCardPaymentsSweepController } from "./http/pending-card-payments-sweep.controller.js";
import { ReplayFirstPaymentsController } from "./http/replay-first-payments.controller.js";
import {
  PrismaCardCustomerDirectory,
  PrismaCardCustomerRecorder,
} from "./infrastructure/prisma-card-customer.directory.js";
import {
  PrismaCardAccountEntitiesRepository,
  PrismaEntityCardAccountsReader,
} from "./infrastructure/prisma-card-account-entities.repository.js";
import { PrismaCardPaymentRepository } from "./infrastructure/prisma-card-payment.repository.js";
import { PrismaCardRefundLedgerRepository } from "./infrastructure/prisma-card-refund-ledger.repository.js";
import { PrismaCardRefundRequestLease } from "./infrastructure/prisma-card-refund-request.lease.js";
import { PrismaCardRefundRequestRepository } from "./infrastructure/prisma-card-refund-request.repository.js";
import { PrismaCardRefundSweepReader } from "./infrastructure/prisma-card-refund-sweep.reader.js";
import {
  PrismaIntentRelabelQueue,
  PrismaIntentRelabelRepository,
} from "./infrastructure/prisma-intent-relabel.repository.js";
import { PrismaCardSettlementReader } from "./infrastructure/prisma-card-settlement.reader.js";
import { PrismaSucceededCardRefundsReader } from "./infrastructure/prisma-succeeded-card-refunds.reader.js";
import { PrismaPendingCardPaymentsReader } from "./infrastructure/prisma-pending-card-payments.reader.js";
import { PrismaTakeoverReader } from "./infrastructure/prisma-takeover.reader.js";
import { RegistryCardProviders } from "./infrastructure/registry-card-providers.js";
import { PrismaSubjectCardAccountsReader } from "./infrastructure/prisma-subject-card-accounts.reader.js";

/**
 * **Le bloc de l'encaissement par carte** (plan
 * `documentation/payment/le-bloc-payment.md`,
 * lots P0 et P1.b) : il encaisse et rembourse pour un sujet opaque, tient
 * l'état de l'argent carte, et seul il parle au prestataire des cartes.
 *
 * **Global**, comme `MailModule` : un bloc métier n'a le droit d'importer que
 * le canal (`payment/channels/`), pas ce module — la matrice du § 3 de
 * `CLAUDE.md` dit « port uniquement ».
 *
 * 🔴 **Deux jetons ne sont pas fournis ici**, et c'est voulu : la racine de
 * composition les pose, elle seule connaissant à la fois les comptes et les
 * types de sujet — `CardAccountDefaults` (la valeur `order → lfc-stripe`) et
 * `SubjectSettlements` (l'implémenteur `order` de `lafoliecoffee/orders`).
 *
 * Branché au lot P0.c2 (2026-11-09) : `appBootstrap/wiring/payment/card-payment-feed.module.ts`
 * fournit les deux jetons et `AppModule` importe les deux modules ; le webhook
 * de `lafoliecoffee/payments` est retiré le même jour — les deux routes
 * `POST /payments/webhook` n'ont jamais coexisté.
 */
@Global()
@Module({
  controllers: [
    CardPaymentsWebhookController,
    ReplayFirstPaymentsController,
    AdminCardRefundsController,
    AdminCardAccountEntitiesController,
    CardRefundSweepController,
    PendingCardPaymentsSweepController,
    IntentRelabelSweepController,
  ],
  providers: [
    { provide: CardPaymentRepository, useClass: PrismaCardPaymentRepository },
    { provide: TakeoverReader, useClass: PrismaTakeoverReader },
    { provide: CardProviders, useClass: RegistryCardProviders },
    CardAccountChoice,
    // Le client du payeur, par compte (le-pointage-stripe.md, § 2).
    { provide: CardCustomerReader, useClass: PrismaCardCustomerDirectory },
    { provide: CardCustomerRecorder, useClass: PrismaCardCustomerRecorder },
    CardCustomerResolution,
    ProviderPaymentResolver,
    IntentOutcomeRecorder,
    { provide: CardPayments, useClass: BlockCardPayments },
    // Le libellé définitif, une fois le sujet enregistré (le-pointage-stripe.md, § 3).
    { provide: IntentRelabelRepository, useClass: PrismaIntentRelabelRepository },
    { provide: IntentRelabelQueue, useClass: PrismaIntentRelabelQueue },
    IntentRelabelPoster,
    { provide: CardPaymentLabels, useClass: BlockCardPaymentLabels },
    SweepIntentRelabelsHandler,
    ListCardAccountsHandler,
    { provide: CardSettlementReader, useClass: PrismaCardSettlementReader },
    // L'argent rendu, par lot, que l'export des ventes lit (plan
    // `documentation/commandes/export/plan-export-des-ventes.md`, § 5).
    { provide: SucceededCardRefundsReader, useClass: PrismaSucceededCardRefundsReader },
    // Le balayage des paiements en attente (plan B).
    { provide: PendingCardPaymentsReader, useClass: PrismaPendingCardPaymentsReader },
    // Le remboursement (lot P1.b) : la demande, le carnet, l'exécuteur, le constat.
    { provide: CardRefundRequestRepository, useClass: PrismaCardRefundRequestRepository },
    { provide: CardRefundRequestLease, useClass: PrismaCardRefundRequestLease },
    { provide: CardRefundSweepReader, useClass: PrismaCardRefundSweepReader },
    { provide: CardRefundLedgerRepository, useClass: PrismaCardRefundLedgerRepository },
    { provide: CardRefundDispatch, useClass: BusCardRefundDispatch },
    { provide: CardRefunds, useClass: BlockCardRefunds },
    CardRefundScope,
    CardRefundOutcomes,
    CardRefundBell,
    CardRefundEffectsWriter,
    CardRefundRetrier,
    CardRefundIssuancePreparation,
    CardRefundIssuanceRecorder,
    CardRefundObservation,
    RecordProviderEventHandler,
    ReplayFirstPaymentsHandler,
    GetCardPublishableKeyHandler,
    IssueCardRefundHandler,
    SweepCardRefundsHandler,
    SweepPendingCardPaymentsHandler,
    RetryCardRefundHandler,
    SettleCardRefundElsewhereHandler,
    // Les sociétés d'un compte (folie-event/plan-e4.md, § 6).
    { provide: CardAccountEntitiesRepository, useClass: PrismaCardAccountEntitiesRepository },
    { provide: EntityCardAccountsReader, useClass: PrismaEntityCardAccountsReader },
    { provide: SubjectCardAccountsReader, useClass: PrismaSubjectCardAccountsReader },
    LinkCardAccountEntityHandler,
  ],
  exports: [
    CardPayments,
    CardPaymentLabels,
    CardSettlementReader,
    SucceededCardRefundsReader,
    CardRefunds,
    CardProviders,
    EntityCardAccountsReader,
  ],
})
export class CardPaymentModule {}
