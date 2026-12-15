import type { Provider, Type } from "@nestjs/common";

import { AbandonAdjustmentDraftHandler } from "./application/commands/abandon-adjustment-draft.handler.js";
import { SaveAdjustmentDraftHandler } from "./application/commands/save-adjustment-draft.handler.js";
import { AdjustmentDraftForms } from "./application/drafts/adjustment-draft-forms.js";
import { DeliveredCorrectionDraftForm } from "./application/drafts/delivered-correction-draft.form.js";
import { DeliveredReviewDraftForm } from "./application/drafts/delivered-review-draft.form.js";
import { SubstitutionDraftForm } from "./application/drafts/substitution-draft.form.js";
import { ProposeDeliveredReviewHandler } from "./application/commands/propose-delivered-review.handler.js";
import { DeliveredReviewExecutor } from "./application/gestures/delivered-review.executor.js";
import { GetDeliveredReviewStateHandler } from "./application/queries/get-delivered-review-state.handler.js";
import { PreviewDeliveredReviewHandler } from "./application/queries/preview-delivered-review.handler.js";
import { AdminDeliveredReviewController } from "./http/admin-delivered-review.controller.js";
import { AdminDeliveredReviewDraftController } from "./http/admin-delivered-review-draft.controller.js";
import { SupplementDraftForm } from "./application/drafts/supplement-draft.form.js";
import { GetAdjustmentDraftHandler } from "./application/queries/get-adjustment-draft.handler.js";
import { LiveDrafts } from "./application/services/live-drafts.js";
import { ProposalDrafts } from "./application/services/proposal-drafts.js";
import { AdjustmentDraftRepository } from "./domain/ports/adjustment-draft.repository.js";
import { OpenDraftsReader } from "./domain/ports/open-drafts.reader.js";
import { PrismaAdjustmentDraftRepository } from "./infrastructure/prisma-adjustment-draft.repository.js";
import { PrismaOpenDraftsReader } from "./infrastructure/prisma-open-drafts.reader.js";
import { AdminDeliveredCorrectionDraftController } from "./http/admin-delivered-correction-draft.controller.js";
import { AdminSubstitutionDraftController } from "./http/admin-substitution-draft.controller.js";
import { AdminSupplementDraftController } from "./http/admin-supplement-draft.controller.js";
import { ApproveProposalHandler } from "./application/commands/approve-proposal.handler.js";
import { PointOrdersHandler } from "./application/commands/point-orders.handler.js";
import { ProposeDeliveredCorrectionHandler } from "./application/commands/propose-delivered-correction.handler.js";
import { ProposeDeliveredSupplementHandler } from "./application/commands/propose-delivered-supplement.handler.js";
import { ProposeSubstitutionHandler } from "./application/commands/propose-substitution.handler.js";
import { ProposeObservedCancellationHandler } from "./application/commands/propose-observed-cancellation.handler.js";
import { RejectProposalHandler } from "./application/commands/reject-proposal.handler.js";
import { WithdrawProposalHandler } from "./application/commands/withdraw-proposal.handler.js";
import { RecordHandoverAfterTheFactHandler } from "./application/commands/record-handover-after-the-fact.handler.js";
import { RecordHandoversAfterTheFactHandler } from "./application/commands/record-handovers-after-the-fact.handler.js";
import { HandoverAfterTheFactRecorder } from "./application/services/handover-after-the-fact-recorder.js";
import { ResolveStopAfterTheFactHandler } from "./application/commands/resolve-stop-after-the-fact.handler.js";
import { RetractPointageHandler } from "./application/commands/retract-pointage.handler.js";
import { SetAdjustmentFourEyesHandler } from "./application/commands/set-adjustment-four-eyes.handler.js";
import { SetPointageHoldHandler } from "./application/commands/set-pointage-hold.handler.js";
import type { AdjustmentGestureExecutor } from "./application/gestures/adjustment-gesture-executor.js";
import { AdjustmentGestureExecutors } from "./application/gestures/adjustment-gesture-executors.js";
import { DeliveredCorrectionExecutor } from "./application/gestures/delivered-correction.executor.js";
import { DeliveredSupplementExecutor } from "./application/gestures/delivered-supplement.executor.js";
import { ObservedCancellationExecutor } from "./application/gestures/observed-cancellation.executor.js";
import { SubstitutionExecutor } from "./application/gestures/substitution.executor.js";
import { DropPointageOnBillingSettled } from "./application/handlers/drop-pointage-on-billing-settled.handler.js";
import { GetFlowRateHandler } from "./application/queries/get-flow-rate.handler.js";
import { GetPointageClosurePayerHandler } from "./application/queries/get-pointage-closure-payer.handler.js";
import { GetAdjustmentFourEyesHandler } from "./application/queries/get-adjustment-four-eyes.handler.js";
import { GetPointageHoldHandler } from "./application/queries/get-pointage-hold.handler.js";
import { ListLivePointagesHandler } from "./application/queries/list-live-pointages.handler.js";
import { GetOrderAdjustmentStateHandler } from "./application/queries/get-order-adjustment-state.handler.js";
import { ListAdjustmentProposalsHandler } from "./application/queries/list-adjustment-proposals.handler.js";
import { ListOpenStopsHandler } from "./application/queries/list-open-stops.handler.js";
import { ListPointageClosuresHandler } from "./application/queries/list-pointage-closures.handler.js";
import { ListPointageDaysHandler } from "./application/queries/list-pointage-days.handler.js";
import { GetPointageDayHandler } from "./application/queries/get-pointage-day.handler.js";
import { PointageClosuresReading } from "./application/services/pointage-closures-reading.js";
import { PreviewDeliveredCorrectionHandler } from "./application/queries/preview-delivered-correction.handler.js";
import { PreviewDeliveredSupplementHandler } from "./application/queries/preview-delivered-supplement.handler.js";
import { PreviewObservedCancellationHandler } from "./application/queries/preview-observed-cancellation.handler.js";
import { PreviewSubstitutionHandler } from "./application/queries/preview-substitution.handler.js";
import { AdjustmentBell } from "./application/services/adjustment-bell.js";
import { ClosureBoardSource } from "./application/services/closure-board-source.js";
import { PointageFall } from "./application/services/pointage-fall.js";
import { ProposalBell } from "./application/services/proposal-bell.js";
import { ProposalExecutionFailures } from "./application/services/proposal-execution-failures.js";
import { ProposalOutcomes } from "./application/services/proposal-outcomes.js";
import { AccountingAdjustmentLedger } from "./domain/ports/accounting-adjustment.ledger.js";
import { AdjustmentProposalRepository } from "./domain/ports/adjustment-proposal.repository.js";
import { AdjustmentProposalsReader } from "./domain/ports/adjustment-proposals.reader.js";
import { ClosureBoardReader } from "./domain/ports/closure-board.reader.js";
import { OfferedOrdersReader } from "./domain/ports/offered-orders.reader.js";
import { WithoutMoneyRegimesReader } from "./domain/ports/without-money-regimes.reader.js";
import { PrismaOfferedOrdersReader } from "./infrastructure/prisma-offered-orders.reader.js";
import { PrismaWithoutMoneyRegimesReader } from "./infrastructure/prisma-without-money-regimes.reader.js";
import { OfferedAtClosures } from "./application/services/offered-at-closures.js";
import { PointInHouseOrdersHandler } from "./application/commands/point-in-house-orders.handler.js";
import { GetInHousePointageHandler } from "./application/queries/get-in-house-pointage.handler.js";
import { InHouseOrdersReader } from "./domain/ports/in-house-orders.reader.js";
import { PrismaInHouseOrdersReader } from "./infrastructure/prisma-in-house-orders.reader.js";
import { AdminInHousePointageController } from "./http/admin-in-house-pointage.controller.js";
import { FlowRateReader } from "./domain/ports/flow-rate.reader.js";
import { LivePointagesReader } from "./domain/ports/live-pointages.reader.js";
import { OrderReceivedOnReader } from "./domain/ports/order-received-on.reader.js";
import { PrismaOrderReceivedOnReader } from "./infrastructure/prisma-order-received-on.reader.js";
import { PayerTradeNamesReader } from "./domain/ports/payer-trade-names.reader.js";
import { SnapshotPayerTradeNamesReader } from "./infrastructure/snapshot-payer-trade-names.reader.js";
import { OrderPointageRepository } from "./domain/ports/order-pointage.repository.js";
import { PointableOrdersReader } from "./domain/ports/pointable-orders.reader.js";
import { AccountingSettingsLock } from "./domain/ports/accounting-settings.lock.js";
import {
  AdjustmentFourEyesReader,
  AdjustmentFourEyesWriter,
} from "./domain/ports/adjustment-four-eyes.store.js";
import { PointageHoldReader, PointageHoldWriter } from "./domain/ports/pointage-hold.store.js";
import { PendingProposalsReader } from "./domain/ports/pending-proposals.reader.js";
import { PointageReader } from "./domain/ports/pointage.reader.js";
import { AdminAccountingAdjustmentsController } from "./http/admin-accounting-adjustments.controller.js";
import { AdminAdjustmentProposalsController } from "./http/admin-adjustment-proposals.controller.js";
import { AdminDeliveredCorrectionController } from "./http/admin-delivered-correction.controller.js";
import { AdminDeliveredSupplementController } from "./http/admin-delivered-supplement.controller.js";
import { AdminSubstitutionController } from "./http/admin-substitution.controller.js";
import { AdminAccountingPointageController } from "./http/admin-accounting-pointage.controller.js";
import { AdminAdjustmentFourEyesReadingController } from "./http/admin-adjustment-four-eyes-reading.controller.js";
import { AdminAdjustmentFourEyesController } from "./http/admin-adjustment-four-eyes.controller.js";
import { AdminPointageHoldController } from "./http/admin-pointage-hold.controller.js";
import { PrismaAccountingAdjustmentLedger } from "./infrastructure/prisma-accounting-adjustment.ledger.js";
import { PrismaAdjustmentProposalRepository } from "./infrastructure/prisma-adjustment-proposal.repository.js";
import { PrismaAdjustmentProposalsReader } from "./infrastructure/prisma-adjustment-proposals.reader.js";
import { PrismaClosureBoardReader } from "./infrastructure/prisma-closure-board.reader.js";
import { PrismaFlowRateReader } from "./infrastructure/prisma-flow-rate.reader.js";
import { PrismaOrderPointageRepository } from "./infrastructure/prisma-order-pointage.repository.js";
import { PrismaAccountingSettingsLock } from "./infrastructure/prisma-accounting-settings.lock.js";
import { PrismaAdjustmentFourEyesStore } from "./infrastructure/prisma-adjustment-four-eyes.store.js";
import { PrismaPointageHoldStore } from "./infrastructure/prisma-pointage-hold.store.js";
import { PrismaPendingProposalsReader } from "./infrastructure/prisma-pending-proposals.reader.js";
import { PrismaPointageReader } from "./infrastructure/prisma-pointage.reader.js";

/**
 * **Les gestes validés à deux**, un exécuteur par geste
 * (`le-pointage-et-les-rattrapages.md`) : l'annulation
 * constatée, le livré corrigé, le complément constaté après coup et le
 * remplacement d'un article, et la revue du bon remis qui compose les
 * trois derniers. Un geste neuf s'ajoute ici par sa classe :
 * la proposition et la validation le trouvent au registre, sans changer.
 */
const ADJUSTMENT_GESTURE_EXECUTORS = [
  ObservedCancellationExecutor,
  DeliveredCorrectionExecutor,
  DeliveredSupplementExecutor,
  SubstitutionExecutor,
  DeliveredReviewExecutor,
] as const;

/**
 * **Les rattrapages de la comptabilité**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : les gestes, leur trace, leur cloche, et le taux de commandes
 * sans rattrapage. Les guichets du retrait (`HandoverAdjustmentDesk`) et de
 * la livraison (`StopAdjustmentDesk`, `OpenStopsReader`,
 * `OpenStopOrdersReader`) sont reliés dans `appBootstrap`. À part du module, qui
 * dépasse déjà la taille d'un fichier.
 *
 * Le pointage (§ 27 et § 28) y vit aussi : la vue par clôture, pointer et
 * dépointer, le réglage qui retient la facture, la chute d'un pointage, et
 * `PointageReader` — ce que l'émission de la facture lit.
 *
 * La validation à deux (§§ 26, 29 et 30) aussi : les propositions, leur
 * registre des gestes — l'annulation constatée, le livré corrigé (§§ 33 et
 * 34), le complément constaté après coup (§§ 35 et 36), le remplacement d'un
 * article (§ 35, partie 7) —, et `PendingProposalsReader` — ce que l'émission, la vue par clôture
 * et le pointage lisent d'une proposition vivante.
 */
export const ACCOUNTING_ADJUSTMENTS_PROVIDERS: readonly Provider[] = [
  { provide: AccountingAdjustmentLedger, useClass: PrismaAccountingAdjustmentLedger },
  { provide: FlowRateReader, useClass: PrismaFlowRateReader },
  AdjustmentBell,
  HandoverAfterTheFactRecorder,
  RecordHandoverAfterTheFactHandler,
  RecordHandoversAfterTheFactHandler,
  ResolveStopAfterTheFactHandler,
  ListOpenStopsHandler,
  GetFlowRateHandler,
  PrismaPointageHoldStore,
  { provide: PointageHoldReader, useExisting: PrismaPointageHoldStore },
  { provide: PointageHoldWriter, useExisting: PrismaPointageHoldStore },
  PrismaAdjustmentFourEyesStore,
  { provide: AdjustmentFourEyesReader, useExisting: PrismaAdjustmentFourEyesStore },
  { provide: AdjustmentFourEyesWriter, useExisting: PrismaAdjustmentFourEyesStore },
  { provide: AccountingSettingsLock, useClass: PrismaAccountingSettingsLock },
  PrismaPointageReader,
  { provide: PointageReader, useExisting: PrismaPointageReader },
  { provide: LivePointagesReader, useExisting: PrismaPointageReader },
  { provide: OrderReceivedOnReader, useClass: PrismaOrderReceivedOnReader },
  SnapshotPayerTradeNamesReader,
  { provide: PayerTradeNamesReader, useExisting: SnapshotPayerTradeNamesReader },
  PrismaClosureBoardReader,
  { provide: ClosureBoardReader, useExisting: PrismaClosureBoardReader },
  { provide: PointableOrdersReader, useExisting: PrismaClosureBoardReader },
  { provide: OrderPointageRepository, useClass: PrismaOrderPointageRepository },
  PointageFall,
  ClosureBoardSource,
  { provide: OfferedOrdersReader, useClass: PrismaOfferedOrdersReader },
  OfferedAtClosures,
  PointageClosuresReading,
  PointOrdersHandler,
  // Le pointage des restaurants (voir `commandes-a-zero-et-offertes.md`,
  // § 8) : sa lecture, sa vue et son geste, à part de l'assiette.
  { provide: InHouseOrdersReader, useClass: PrismaInHouseOrdersReader },
  GetInHousePointageHandler,
  PointInHouseOrdersHandler,
  RetractPointageHandler,
  SetPointageHoldHandler,
  GetPointageHoldHandler,
  SetAdjustmentFourEyesHandler,
  GetAdjustmentFourEyesHandler,
  ListLivePointagesHandler,
  ListPointageClosuresHandler,
  ListPointageDaysHandler,
  GetPointageDayHandler,
  GetPointageClosurePayerHandler,
  DropPointageOnBillingSettled,
  ...ADJUSTMENT_GESTURE_EXECUTORS,
  {
    provide: AdjustmentGestureExecutors,
    useFactory: (...executors: readonly AdjustmentGestureExecutor[]) =>
      new AdjustmentGestureExecutors(executors),
    inject: [...ADJUSTMENT_GESTURE_EXECUTORS],
  },
  { provide: AdjustmentProposalRepository, useClass: PrismaAdjustmentProposalRepository },
  { provide: AdjustmentProposalsReader, useClass: PrismaAdjustmentProposalsReader },
  { provide: WithoutMoneyRegimesReader, useClass: PrismaWithoutMoneyRegimesReader },
  { provide: PendingProposalsReader, useClass: PrismaPendingProposalsReader },
  ProposalBell,
  ProposalExecutionFailures,
  ProposalOutcomes,
  ProposeObservedCancellationHandler,
  ProposeDeliveredCorrectionHandler,
  ProposeDeliveredSupplementHandler,
  ProposeSubstitutionHandler,
  ProposeDeliveredReviewHandler,
  ApproveProposalHandler,
  RejectProposalHandler,
  WithdrawProposalHandler,
  PreviewObservedCancellationHandler,
  PreviewDeliveredCorrectionHandler,
  PreviewDeliveredSupplementHandler,
  PreviewSubstitutionHandler,
  GetDeliveredReviewStateHandler,
  PreviewDeliveredReviewHandler,
  ListAdjustmentProposalsHandler,
  GetOrderAdjustmentStateHandler,
  // Le brouillon des gestes à articles : une forme par geste, des commandes communes.
  { provide: AdjustmentDraftRepository, useClass: PrismaAdjustmentDraftRepository },
  { provide: OpenDraftsReader, useClass: PrismaOpenDraftsReader },
  {
    provide: AdjustmentDraftForms,
    useFactory: () =>
      new AdjustmentDraftForms([
        new SubstitutionDraftForm(),
        new DeliveredCorrectionDraftForm(),
        new SupplementDraftForm(),
        new DeliveredReviewDraftForm(),
      ]),
  },
  LiveDrafts,
  ProposalDrafts,
  SaveAdjustmentDraftHandler,
  AbandonAdjustmentDraftHandler,
  GetAdjustmentDraftHandler,
];

export const ACCOUNTING_ADJUSTMENTS_CONTROLLERS: readonly Type[] = [
  AdminAccountingAdjustmentsController,
  AdminAccountingPointageController,
  AdminInHousePointageController,
  AdminPointageHoldController,
  AdminAdjustmentFourEyesController,
  AdminAdjustmentFourEyesReadingController,
  AdminAdjustmentProposalsController,
  AdminDeliveredCorrectionController,
  AdminDeliveredSupplementController,
  AdminSubstitutionController,
  AdminSubstitutionDraftController,
  AdminDeliveredCorrectionDraftController,
  AdminSupplementDraftController,
  AdminDeliveredReviewController,
  AdminDeliveredReviewDraftController,
];
