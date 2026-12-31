import { ORDER_REVIEW_CONTROLLERS, ORDER_REVIEW_PROVIDERS } from "./order-review.providers.js";
import { Module } from "@nestjs/common";

import { CatalogModule } from "../catalog/catalog.module.js";
import { DeliveryAvailabilityModule } from "../delivery-availability/delivery-availability.module.js";
import { OrderOpeningModule } from "../order-opening/order-opening.module.js";
import { DeliveryZonesModule } from "../delivery-zones/delivery-zones.module.js";
import { OrderCutoffsModule } from "../order-cutoffs/order-cutoffs.module.js";
import { OrderWaiversModule } from "../order-waivers/order-waivers.module.js";
import { OrderDeliveryVatReader } from "./domain/ports/order-delivery-vat.reader.js";
import { ProrataDeliveryVatReader } from "./infrastructure/prorata-delivery-vat.reader.js";
import { PlatformContentModule } from "../content/content.module.js";
import { PricerModule } from "../pricing/pricer.module.js";
import { PickupAddressesModule } from "../pickup-addresses/pickup-addresses.module.js";
import { MarkOrderFulfilledHandler } from "./application/commands/mark-order-fulfilled.handler.js";
import { MarkOrderReadyHandler } from "./application/commands/mark-order-ready.handler.js";
import { SendGuestOrderNotice } from "./notices/application/handlers/send-guest-order-notice.handler.js";
import { SendGuestOrderNoticeOnPaid } from "./notices/application/handlers/send-guest-order-notice-on-paid.handler.js";
import { SendOrderPlacedMail } from "./notices/application/handlers/send-order-placed-mail.handler.js";
import { SendOrderRevisedMail } from "./revision/application/handlers/send-order-revised-mail.handler.js";
import { SendOrderReadyMail } from "./notices/application/handlers/send-order-ready-mail.handler.js";
import { DeliveryEnRouteMail } from "./notices/application/services/delivery-en-route-mail.service.js";
import { SendOrderSettledMail } from "./notices/application/handlers/send-order-settled-mail.handler.js";
import { RingFailedProSettlement } from "./application/handlers/ring-failed-pro-settlement.handler.js";
import { DescribeCardPaymentOnOrderPlaced } from "./application/handlers/describe-card-payment-on-order-placed.handler.js";
import { SendPaymentExpiredMail } from "./notices/application/handlers/send-payment-expired-mail.handler.js";
import { FailedSettlementReader } from "./domain/ports/failed-settlement.reader.js";
import { PrismaFailedSettlementReader } from "./infrastructure/prisma-failed-settlement.reader.js";
import { OrderNoticeSummaryReader } from "./domain/ports/order-notice-summary.reader.js";
import { PrismaOrderNoticeSummaryReader } from "./infrastructure/prisma-order-notice-summary.reader.js";
import { UnsettledSettlementReader } from "./domain/ports/unsettled-settlement.reader.js";
import { PrismaUnsettledSettlementReader } from "./infrastructure/prisma-unsettled-settlement.reader.js";
import { UnpaidLinkOrderReader } from "./domain/ports/unpaid-link-order.reader.js";
import { PrismaUnpaidLinkOrderReader } from "./infrastructure/prisma-unpaid-link-order.reader.js";
import { SendSettlementRemindersHandler } from "./application/commands/send-settlement-reminders.handler.js";
import { SettlementRemindersController } from "./http/admin-settlement-reminders.controller.js";
import { UnsettledShopOrdersController } from "./http/admin-unsettled-shop-orders.controller.js";
import { ShopOrdersController } from "./http/shop-orders.controller.js";
import { ExpireUnsettledShopOrdersHandler } from "./application/commands/expire-unsettled-shop-orders.handler.js";
import { ReplaceUnsettledShopOrders } from "./application/handlers/replace-unsettled-shop-orders.handler.js";
import { UnsettledShopOrderExpiry } from "./application/services/unsettled-shop-order-expiry.service.js";
import { UnsettledShopOrderReader } from "./domain/ports/unsettled-shop-order.reader.js";
import { UnsettledShopOrderCanceller } from "./cancellation/domain/ports/unsettled-shop-order.canceller.js";
import { PrismaUnsettledShopOrderReader } from "./infrastructure/prisma-unsettled-shop-order.reader.js";
import { PrismaUnsettledShopOrderCanceller } from "./cancellation/infrastructure/prisma-unsettled-shop-order.canceller.js";
import { CancelledOrderPaymentReader } from "./cancellation/domain/ports/cancelled-order-payment.reader.js";
import { PrismaCancelledOrderPaymentReader } from "./cancellation/infrastructure/prisma-cancelled-order-payment.reader.js";
import { ORDER_CARD_REFUND_PROVIDERS } from "./order-card-refund.providers.js";
import {
  ORDER_SHORTFALL_REFUND_CONTROLLERS,
  ORDER_SHORTFALL_REFUND_EXPORTS,
  ORDER_SHORTFALL_REFUND_PROVIDERS,
} from "./order-shortfall-refund.providers.js";
import {
  ORDER_REVISION_CONTROLLERS,
  ORDER_REVISION_PROVIDERS,
} from "./revision/order-revision.providers.js";
import {
  ORDER_BACKORDER_CONTROLLERS,
  ORDER_BACKORDER_PROVIDERS,
} from "./backorder/backorder.providers.js";
import {
  ORDER_PLANNED_RECOVERY_CONTROLLERS,
  ORDER_PLANNED_RECOVERY_PROVIDERS,
} from "./planned-recovery/planned-recovery.providers.js";
import {
  ORDER_SHORTFALL_CONTROLLERS,
  ORDER_SHORTFALL_EXPORTS,
  ORDER_SHORTFALL_PROVIDERS,
} from "./order-shortfall.providers.js";
import {
  ORDER_EXTERNAL_ORDER_NUMBER_CONTROLLERS,
  ORDER_EXTERNAL_ORDER_NUMBER_PROVIDERS,
} from "./order-external-order-number.providers.js";
import {
  ORDER_INVOICE_SEPARATION_CONTROLLERS,
  ORDER_INVOICE_SEPARATION_PROVIDERS,
} from "./order-invoice-separation.providers.js";
import {
  ORDER_BUDGET_COMMITMENT_CONTROLLERS,
  ORDER_BUDGET_COMMITMENT_PROVIDERS,
} from "./order-budget-commitment.providers.js";
import { QuotedCommitmentAccepting } from "./application/services/quoted-commitment-accepting.js";
import { ORDER_CUSTOMER_NUDGES_PROVIDERS } from "./order-customer-nudges.providers.js";
import { ORDER_DAILY_SUMMARY_PROVIDERS } from "./order-daily-summary.providers.js";
import { ORDER_NO_SHOW_PROVIDERS } from "./order-no-show.providers.js";
import { ORDER_THIRD_PARTY_REFERENCE_PROVIDERS } from "./order-third-party-reference.providers.js";
import { ORDER_LATE_TOLERANCE_PROVIDERS } from "./order-late-tolerance.providers.js";
import { ORDER_ITEM_LIMIT_OVERRIDE_PROVIDERS } from "./order-item-limit-override.providers.js";
import {
  CUSTOMER_CANCELLATION_CONTROLLERS,
  CUSTOMER_CANCELLATION_PROVIDERS,
} from "./cancellation/customer-cancellation.providers.js";
import { OrderCancellation } from "./cancellation/application/services/order-cancellation.service.js";
import { OBSERVED_CANCELLATION_PROVIDERS } from "./cancellation/observed-cancellation.providers.js";
import { DELIVERED_SUPPLEMENT_PROVIDERS } from "./supplement/delivered-supplement.providers.js";
import { DeliveredSupplementDesk } from "./supplement/domain/ports/delivered-supplement.desk.js";
import { DeliveredSupplementPlacing } from "./supplement/domain/ports/delivered-supplement-placing.js";
import { OrderSubstitutionsReader } from "./supplement/domain/ports/order-substitutions.reader.js";
import { GestureSupplementsReader } from "./supplement/domain/ports/gesture-supplements.reader.js";
import { OrderSupplementLinksReader } from "./supplement/domain/ports/order-supplement-links.reader.js";
import { MovableGestureOrdersReader } from "./supplement/domain/ports/movable-gesture-orders.reader.js";
import { MovedGestureOrderCanceller } from "./cancellation/domain/ports/moved-gesture-order.canceller.js";
import { ObservedOrderClosure } from "./cancellation/domain/ports/observed-order-closure.js";
import { OrderWorkshopWithdrawal } from "./application/services/order-workshop-withdrawal.js";
import { OrderWorkshopRevision } from "./revision/application/services/order-workshop-revision.js";
import { RingRefundRejected } from "./application/handlers/ring-refund-rejected.handler.js";
import { PendingSettlementSweep } from "./application/services/pending-settlement-sweep.service.js";
import { SendPaymentFailedMail } from "./notices/application/handlers/send-payment-failed-mail.handler.js";
import { OrderPlacedMail } from "./notices/application/services/order-placed-mail.service.js";
import { OrderReadyMail } from "./notices/application/services/order-ready-mail.service.js";
import { BrandLogoSource } from "../../platform/brand/brand-logo.source.js";
import { BrandModule } from "../../platform/brand/brand.module.js";
import { AppConfig } from "../../platform/config/app-config.js";
import { OrderMailOrigins } from "./domain/ports/order-mail-origins.js";
import { OrderPaymentLinkReader } from "./domain/ports/order-payment-link.reader.js";
import { PrismaOrderPaymentLinkReader } from "./infrastructure/prisma-order-payment-link.reader.js";
import { AdminOrderPaymentLinksController } from "./http/admin-order-payment-links.controller.js";
import { ListOrdersAwaitingPaymentHandler } from "./application/queries/list-orders-awaiting-payment.handler.js";
import { ResendOrderPaymentLinkHandler } from "./application/commands/resend-order-payment-link.handler.js";
import { OrderRecipientReader } from "./domain/ports/order-recipient.reader.js";
import { CompletedOrderReader } from "./domain/ports/completed-order.reader.js";
import { PrismaCompletedOrderReader } from "./infrastructure/prisma-completed-order.reader.js";
import { VoucherOrderReader } from "./domain/ports/voucher-order.reader.js";
import { PrismaVoucherOrderReader } from "./infrastructure/prisma-voucher-order.reader.js";
import { PrismaOrderRecipientReader } from "./infrastructure/prisma-order-recipient.reader.js";
import { OrderLock } from "./domain/ports/order-lock.js";
import { PrismaOrderLock } from "./infrastructure/prisma-order-lock.js";
import { CardIncreaseProposalRepository } from "./revision/domain/ports/card-increase-proposal.repository.js";
import { PrismaCardIncreaseProposalRepository } from "./revision/infrastructure/prisma-card-increase-proposal.repository.js";
import { CardIncreaseProposalReader } from "./revision/domain/ports/card-increase-proposal.reader.js";
import { PrismaCardIncreaseProposalReader } from "./revision/infrastructure/prisma-card-increase-proposal.reader.js";
import { AbandonOrderHandler } from "./application/commands/abandon-order.handler.js";
import { CancelOrderHandler } from "./cancellation/application/commands/cancel-order.handler.js";
import { VoucherRestitutionRefusal } from "./application/services/voucher-restitution-refusal.js";
import { CancellationAllowanceGate } from "./cancellation/application/services/cancellation-allowance-gate.js";
import { CancellationRule } from "./cancellation/application/services/cancellation-rule.js";
import { CancellationPreview } from "./cancellation/application/services/cancellation-preview.js";
import { SendOrderCancelledMail } from "./cancellation/application/handlers/send-order-cancelled-mail.handler.js";
import { CancellationSubjectReader } from "./cancellation/domain/ports/cancellation-subject.reader.js";
import { OrderCancellationRepository } from "./cancellation/domain/ports/order-cancellation.repository.js";
import { OrderShortfallRepository } from "./domain/ports/order-shortfall.repository.js";
import { OrderShortfallReader } from "./domain/ports/order-shortfall.reader.js";
import { PrismaOrderShortfallReader } from "./infrastructure/prisma-order-shortfall.reader.js";
import { OrderBillableReader } from "./domain/ports/order-billable.reader.js";
import { PrismaOrderBillableReader } from "./infrastructure/prisma-order-billable.reader.js";
import { PrismaOrderShortfallRepository } from "./infrastructure/prisma-order-shortfall.repository.js";
import { RecordOrderShortfallHandler } from "./application/commands/record-order-shortfall.handler.js";
import { ClearOrderShortfallHandler } from "./application/commands/clear-order-shortfall.handler.js";
import { OnPackingShortfallReported } from "./application/handlers/on-packing-shortfall-reported.handler.js";
import { OnPackingShortfallCleared } from "./application/handlers/on-packing-shortfall-cleared.handler.js";
import { PrismaCancellationSubjectReader } from "./cancellation/infrastructure/prisma-cancellation-subject.reader.js";
import { PrismaOrderCancellationRepository } from "./cancellation/infrastructure/prisma-order-cancellation.repository.js";
import { AdoptOrderPaymentHandler } from "./application/commands/adopt-order-payment.handler.js";
import { OrderCardPayments } from "./application/services/order-card-payments.js";
import { OrderSubjectSettlement } from "./application/services/order-subject-settlement.js";
import { OrderComplementSettlement } from "./application/services/order-complement-settlement.js";
import {
  CARD_INCREASE_CONTROLLERS,
  CARD_INCREASE_PROVIDERS,
} from "./revision/card-increase.providers.js";
import { OrderRefundOutcomes } from "./application/services/order-refund-outcomes.js";
import { OrderRefundStatusWriter } from "./domain/ports/order-refund-status.writer.js";
import { PrismaOrderRefundStatusWriter } from "./infrastructure/prisma-order-refund-status.writer.js";
import { OrderCardStandingReader } from "./domain/ports/order-card-standing.reader.js";
import {
  OrderCardAdoption,
  OrderCardCancellation,
  OrderCardRetrieval,
} from "./domain/ports/order-card-payments.js";
import { PrismaOrderCardStandingReader } from "./infrastructure/prisma-order-card-standing.reader.js";
import { DiscardParticularOrderDraftHandler } from "./application/commands/discard-particular-order-draft.handler.js";
import { SaveParticularOrderDraftHandler } from "./application/commands/save-particular-order-draft.handler.js";
import { DiscardOrderDraftHandler } from "./application/commands/discard-order-draft.handler.js";
import { PlaceOrderForCustomerHandler } from "./application/commands/place-order-for-customer.handler.js";
import { SaveOrderDraftHandler } from "./application/commands/save-order-draft.handler.js";
import { PlaceOrderHandler } from "./application/commands/place-order.handler.js";
import { CommercePlannedBasketCheck } from "./application/services/commerce-planned-basket-check.js";
import { RecurringOccurrencePlacement } from "./application/services/recurring-occurrence-placement.js";
import { CommercePlannedColumnPlacement } from "./application/services/commerce-planned-column-placement.js";
import { UnattendedOrderPlacement } from "./application/services/unattended-order-placement.js";
import { UnattendedOrdering } from "./application/services/unattended-ordering.js";
import { CommercePlannedOrderingGates } from "./application/services/commerce-planned-ordering-gates.js";
import { PlannedOrderingGates } from "./application/services/planned-ordering-gates.js";
import { PlannedColumnOrderReader } from "./domain/ports/planned-column-order.reader.js";
import { PrismaPlannedColumnOrderReader } from "./infrastructure/prisma-planned-column-order.reader.js";
import { OrdersBasketSalesTerms } from "./application/services/orders-basket-sales-terms.js";
import { OccurrenceOrderReader } from "./domain/ports/occurrence-order.reader.js";
import { PrismaOccurrenceOrderReader } from "./infrastructure/prisma-occurrence-order.reader.js";
import { QuoteOrderHandler } from "./application/queries/quote-order.handler.js";
import { EstimateOrderForCustomerHandler } from "./application/queries/estimate-order-for-customer.handler.js";
import { AdminOrderEstimatesController } from "./http/admin-order-estimates.controller.js";
import { AdminOrderingGridController } from "./http/admin-ordering-grid.controller.js";
import { AdminCounterParticularHistoryController } from "./http/admin-counter-particular-history.controller.js";
import { ListParticularPastOrdersHandler } from "./application/queries/list-particular-past-orders.handler.js";
import { ListParticularSkusHandler } from "./application/queries/list-particular-skus.handler.js";
import { ParticularPastOrdersReader } from "./domain/ports/particular-past-orders.reader.js";
import { PrismaParticularPastOrdersReader } from "./infrastructure/prisma-particular-past-orders.reader.js";
import { AdminCounterParticularOrdersController } from "./http/admin-counter-particular-orders.controller.js";
import { AdminOfferedParticularOrdersController } from "./http/admin-offered-particular-orders.controller.js";
import { AdminCounterNoShowController } from "./http/admin-counter-no-show.controller.js";
import { AdminCounterThirdPartyReferenceController } from "./http/admin-counter-third-party-reference.controller.js";
import { PlaceParticularOrderAtCounterHandler } from "./application/commands/place-particular-order-at-counter.handler.js";
import { PlaceOfferedParticularOrderHandler } from "./application/commands/place-offered-particular-order.handler.js";
import { EstimateParticularOrderAtCounterHandler } from "./application/queries/estimate-particular-order-at-counter.handler.js";
import { EstimateOfferedParticularOrderHandler } from "./application/queries/estimate-offered-particular-order.handler.js";
import { GetClientOrderingFactsHandler } from "./application/queries/get-client-ordering-facts.handler.js";
import { AccountModule } from "../account/account.module.js";
import { ThirdPartyAppsModule } from "../third-party-apps/index.js";
import { QuoteShopCartHandler } from "./application/queries/quote-shop-cart.handler.js";
import { QuoteMyShopCartHandler } from "./application/queries/quote-my-shop-cart.handler.js";
import { ShopCartQuoting } from "./application/services/shop-cart-quoting.service.js";
import { OrderQuoting } from "./application/services/order-quoting.service.js";
import { ForeseenLateFee } from "./application/services/foreseen-late-fee.service.js";
import { GuestSignInOffer } from "./application/services/guest-sign-in-offer.service.js";
import { OrderNumberReader } from "./domain/ports/order-number.reader.js";
import { PrismaOrderNumberReader } from "./infrastructure/prisma-order-number.reader.js";
import { OrderPayerNameReader } from "./domain/ports/order-payer-name.reader.js";
import { PrismaOrderPayerNameReader } from "./infrastructure/prisma-order-payer-name.reader.js";
import { CartAdjustments } from "./application/services/cart-adjustments.service.js";
import { BasketPromotions } from "./application/services/basket-promotions.service.js";
import { DeliveryFeePromotions } from "./application/services/delivery-fee-promotions.service.js";
import { PricingModule } from "../pricing/pricing.module.js";
import { CustomerAudiences } from "./application/services/customer-audiences.service.js";
import { OrderIntake } from "./application/services/order-intake.service.js";
import { CompanyStatusReader } from "./domain/ports/company-status.reader.js";
import { PreferredPickupReader } from "./domain/ports/preferred-pickup.reader.js";
import { ShopQuoteController } from "./http/shop-quote.controller.js";
import { OrderOperations } from "./application/services/order-operations.service.js";
import { OrderDrafting } from "./application/services/order-drafting.service.js";
import { CounterFichePromotionBuyer } from "./application/services/counter-fiche-promotion-buyer.js";
import { PromotionsModule } from "../promotions/promotions.module.js";
import { OrderCutoffNotice } from "./application/services/order-cutoff-notice.service.js";
import { OrderPlanGate } from "./application/services/order-plan-gate.service.js";
import { SameDayOrderReader } from "./domain/ports/same-day-order.reader.js";
import { ShelfCircuit } from "./application/services/shelf-circuit.service.js";
import { ShelfRevising } from "./revision/application/services/shelf-revising.service.js";
import { ResupplyModule } from "../resupply/resupply.module.js";
import { SettingsSameDayOrderReader } from "./infrastructure/settings-same-day-order.reader.js";
import { OrderLinePricing } from "./application/services/order-line-pricing.service.js";
import { GetOrderReceiptAvailabilityHandler } from "./application/queries/get-order-receipt-availability.handler.js";
import { GetAdminOrderHandler } from "./application/queries/get-admin-order.handler.js";
import { GetOrderHandoverProofImageHandler } from "./application/queries/get-order-handover-proof-image.handler.js";
import { GetOrderHandoverProofHandler } from "./application/queries/get-order-handover-proof.handler.js";
import { GetParticularOrderDraftHandler } from "./application/queries/get-particular-order-draft.handler.js";
import { ListParticularOrderDraftsHandler } from "./application/queries/list-particular-order-drafts.handler.js";
import { GetOrderDraftHandler } from "./application/queries/get-order-draft.handler.js";
import { ListOrderDraftSummariesHandler } from "./application/queries/list-order-draft-summaries.handler.js";
import { ListCatalogHandler } from "./application/queries/list-catalog.handler.js";
import { ListCustomerSkusHandler } from "./application/queries/list-customer-skus.handler.js";
import { GetPackingHandler } from "./application/queries/get-packing.handler.js";
import { GetOrderPaymentHandler } from "./application/queries/get-order-payment.handler.js";
import { GetOrderHandler } from "./application/queries/get-order.handler.js";
import { GetOrderSheetHandler } from "./application/queries/get-order-sheet.handler.js";
import { GetAdminOrderSheetPdfHandler } from "./application/queries/get-admin-order-sheet-pdf.handler.js";
import { GetOrderSheetSpecimenHandler } from "./application/queries/get-order-sheet-specimen.handler.js";
import { GetOrderSummarySpecimenHandler } from "./application/queries/get-order-summary-specimen.handler.js";
import { AdminOrderSheetSpecimensController } from "./http/admin-order-sheet-specimens.controller.js";
import { AdminOrderSummarySpecimenController } from "./http/admin-order-summary-specimen.controller.js";
import { GetOrderSheetPdfHandler } from "./application/queries/get-order-sheet-pdf.handler.js";
import { OrderSheetArchive } from "./application/services/order-sheet-archive.service.js";
import { Ord35SheetOperation } from "./infrastructure/ord-35-sheet.operation.js";
import { OrderSheetAttachment } from "./application/services/order-sheet-attachment.service.js";
import { OrderSheetLogoSource } from "./domain/ports/order-sheet-logo.source.js";
import { OrderSheetColorSource } from "./domain/ports/order-sheet-color.source.js";
import { PrismaOrderSheetColorSource } from "./infrastructure/prisma-order-sheet-color.source.js";
import { PrismaOrderPrintColors } from "./infrastructure/prisma-order-print-colors.reader.js";
import { PackingOrderBagLabelReader } from "./infrastructure/packing-order-bag-label.reader.js";
import { MailDeliveryEnRoute } from "./notices/application/handlers/mail-delivery-en-route.handler.js";
import { OnProductionDayClosed } from "./application/handlers/on-production-day-closed.handler.js";
import { OnProductionDayRetaken } from "./application/handlers/on-production-day-retaken.handler.js";
import { OnProductionDayReopened } from "./application/handlers/on-production-day-reopened.handler.js";
import { OrderPlanRelease } from "./domain/ports/order-plan-release.js";
import { PrismaOrderPlanRelease } from "./infrastructure/prisma-order-plan-release.js";
import { OrderLinesForDeliveryNote } from "./domain/ports/order-lines-for-delivery-note.js";
import { PrismaOrderLinesForDeliveryNote } from "./infrastructure/prisma-order-lines-for-delivery-note.js";
import {
  OrderProgressForDeliveryNote,
  OrdersToReconcileDeliveryNotes,
} from "./domain/ports/order-progress-for-delivery-note.js";
import { PrismaOrderProgressForDeliveryNote } from "./infrastructure/prisma-order-progress-for-delivery-note.js";
import { PrismaOrdersToReconcileDeliveryNotes } from "./infrastructure/prisma-orders-to-reconcile-delivery-notes.js";
import { OnOrderHandedOver } from "./application/handlers/on-order-handed-over.handler.js";
import { OnPackingOrderPacked } from "./application/handlers/on-packing-order-packed.handler.js";
import {
  PrismaDayOrdersSource,
  PrismaOrderCarrierFactsReader,
} from "./infrastructure/prisma-day-orders.source.js";
import { PrismaSiteDaySettingsReader } from "./infrastructure/prisma-site-day-settings.reader.js";
import { OrderCarrierFactsReader } from "./domain/ports/order-carrier-facts.reader.js";
import { DayOrdersSource } from "./domain/ports/day-orders.source.js";
import { SiteArrivalOrdersReader } from "./domain/ports/site-arrival-orders.reader.js";
import { PrismaSiteArrivalOrdersReader } from "./infrastructure/prisma-site-arrival-orders.reader.js";
import { SiteDaySettingsReader } from "./domain/ports/site-day-settings.reader.js";
import { SiteDeadlines } from "./application/services/site-deadlines.service.js";
import { SitedDayOrders } from "./application/services/sited-day-orders.service.js";
import { CommerceTransferSites } from "./application/services/commerce-transfer-sites.service.js";
import { CommerceResupplyArrivals } from "./application/services/commerce-resupply-arrivals.service.js";
import { DueThresholds } from "./application/services/due-thresholds.service.js";
import { DeadlineOrdersReader } from "./domain/ports/deadline-orders.reader.js";
import { PrismaDeadlineOrdersReader } from "./infrastructure/prisma-deadline-orders.reader.js";
import { PrismaHandoverSubjectReader } from "./infrastructure/prisma-handover-subject.reader.js";
import { PrismaPendingOrdersReader } from "./infrastructure/prisma-pending-orders.reader.js";
import { GetProductionBatchHandler } from "./application/queries/get-production-batch.handler.js";
import { ListAdminOrdersHandler } from "./application/queries/list-admin-orders.handler.js";
import { ListCompanyOrdersHandler } from "./application/queries/list-company-orders.handler.js";
import { SummarizeCompanyOrdersHandler } from "./application/queries/summarize-company-orders.handler.js";
import { ExportCompanyOrderSummaryCsvHandler } from "./application/queries/export-company-order-summary-csv.handler.js";
import { ExportCompanyOrderSummaryPdfHandler } from "./application/queries/export-company-order-summary-pdf.handler.js";
import { ListPersonalOrdersHandler } from "./application/queries/list-personal-orders.handler.js";
import { CustomerSkuReader } from "./domain/ports/customer-sku.reader.js";
import { CompanyOrderListReader } from "./domain/ports/company-order-list.reader.js";
import { CompanyOrderSummaryReader } from "./domain/ports/company-order-summary.reader.js";
import { OrderSummaryRequesterReader } from "./domain/ports/order-summary-requester.reader.js";
import { OrderAccessReader } from "./domain/ports/order-access.reader.js";
import { OrderGuardReader } from "./domain/ports/order-guard.reader.js";
import { OrderPayerReader } from "./domain/ports/order-payer.reader.js";
import { OrderReader } from "./domain/ports/order.reader.js";
import { AdminOrderListReader } from "./domain/ports/admin-order-list.reader.js";
import { AdminOrderAuthorReader } from "./domain/ports/admin-order-author.reader.js";
import { OrderHistoryReader } from "./domain/ports/order-history.reader.js";
import { PrismaOrderHistoryReader } from "./infrastructure/prisma-order-history.reader.js";
import { GetAdminOrderHistoryHandler } from "./application/queries/get-admin-order-history.handler.js";
import { PrismaAdminOrderListReader } from "./infrastructure/prisma-admin-order-list.reader.js";
import { PrismaAdminOrderAuthorReader } from "./infrastructure/prisma-admin-order-author.reader.js";
import { ParticularOrderDraftRepository } from "./domain/ports/particular-order-draft.repository.js";
import { OrderDraftRepository } from "./domain/ports/order-draft.repository.js";
import { OrderIdempotencyStore } from "./domain/ports/order-idempotency.store.js";
import { OrderRepository } from "./domain/ports/order.repository.js";
import { PrismaCustomerSkuReader } from "./infrastructure/prisma-customer-sku.reader.js";
import { PrismaSuggestedSkuSalesReader } from "./infrastructure/prisma-suggested-sku-sales.reader.js";
import { SuggestedSkuSalesReader } from "../recommendations/domain/ports/suggested-sku-sales.reader.js";
import { CoPurchaseReader } from "../recommendations/domain/ports/co-purchase.reader.js";
import { SalesExportReader } from "./domain/ports/sales-export.reader.js";
import { PrismaSalesExportReader } from "./infrastructure/prisma-sales-export.reader.js";
import { PrismaCoPurchaseReader } from "./infrastructure/prisma-co-purchase.reader.js";
import { PurchaseHistoryReader } from "../recommendations/domain/ports/purchase-history.reader.js";
import { PrismaPurchaseHistoryReader } from "./infrastructure/prisma-purchase-history.reader.js";
import { AudienceOrderReader } from "../audiences/domain/ports/audience-order.reader.js";
import { PrismaAudienceOrderReader } from "./infrastructure/prisma-audience-order.reader.js";
import { PrismaCompanyOrderListReader } from "./infrastructure/prisma-company-order-list.reader.js";
import { PrismaCompanyOrderSummaryReader } from "./infrastructure/prisma-company-order-summary.reader.js";
import { PrismaOrderSummaryRequesterReader } from "./infrastructure/prisma-order-summary-requester.reader.js";
import { PrismaOrderAccessReader } from "./infrastructure/prisma-order-access.reader.js";
import { CompanySnapshotModule } from "../shared/company-snapshot/company-snapshot.module.js";
import { PrismaOrderGuardReader } from "./infrastructure/prisma-order-guard.reader.js";
import { CounterAccountCeilingCheck } from "./application/services/counter-account-ceiling-check.js";
import { CounterAccountCeilingReader } from "./domain/ports/counter-account-ceiling.reader.js";
import { CounterAccountOutstandingReader } from "./domain/ports/counter-account-outstanding.reader.js";
import { PrismaCounterAccountCeilingReader } from "./infrastructure/prisma-counter-account-ceiling.reader.js";
import { PrismaCounterAccountOutstandingReader } from "./infrastructure/prisma-counter-account-outstanding.reader.js";
import { AdminCounterAccountCeilingController } from "./http/admin-counter-account-ceiling.controller.js";
import { SetCounterAccountCeilingHandler } from "./application/commands/set-counter-account-ceiling.handler.js";
import { GetCounterAccountCeilingHandler } from "./application/queries/get-counter-account-ceiling.handler.js";
import { CounterAccountCeilingSettingReader } from "./domain/ports/counter-account-ceiling-setting.reader.js";
import { CounterAccountCeilingSettingRepository } from "./domain/ports/counter-account-ceiling-setting.repository.js";
import {
  PrismaCounterAccountCeilingSettingReader,
  PrismaCounterAccountCeilingSettingRepository,
} from "./infrastructure/prisma-counter-account-ceiling-setting.js";
import { PrismaPreferredPickupReader } from "./infrastructure/prisma-preferred-pickup.reader.js";
import { PrismaOrderPayerReader } from "./infrastructure/prisma-order-payer.reader.js";
import { PrismaParticularOrderDraftRepository } from "./infrastructure/prisma-particular-order-draft.repository.js";
import { PrismaOrderDraftRepository } from "./infrastructure/prisma-order-draft.repository.js";
import { PrismaOrderReader } from "./infrastructure/prisma-order.reader.js";
import { PrismaOrderIdempotencyStore } from "./infrastructure/prisma-order-idempotency.store.js";
import { PrismaShopOrderIdempotencyStore } from "./infrastructure/prisma-shop-order-idempotency.store.js";
import { PrismaGuestBuyerRegistrar } from "./infrastructure/prisma-guest-buyer.registrar.js";
import { GuestBuyerRegistrar } from "./domain/ports/guest-buyer.registrar.js";
import { PrismaGuestOrderNoticeReader } from "./infrastructure/prisma-guest-order-notice.reader.js";
import { GuestOrderNoticeReader } from "./domain/ports/guest-order-notice.reader.js";
import { ShopOrderIdempotencyStore } from "./domain/ports/shop-order-idempotency.store.js";
import { PlaceShopOrderHandler } from "./application/commands/place-shop-order.handler.js";
import { OrderMarketingConsent } from "./application/services/order-marketing-consent.js";
import { PrismaOrderRepository } from "./infrastructure/prisma-order.repository.js";
import { CompanyOrdersController } from "./http/company-orders.controller.js";
import { AdminCatalogController } from "./http/admin-catalog.controller.js";
import { AdminParticularOrderDraftsController } from "./http/admin-particular-order-drafts.controller.js";
import { AdminOrderDraftsController } from "./http/admin-order-drafts.controller.js";
import { AdminOpenShopCartsController } from "./http/admin-open-shop-carts.controller.js";
import { EmptyOpenShopCartHandler } from "./application/commands/empty-open-shop-cart.handler.js";
import { ListOpenShopCartsHandler } from "./application/queries/list-open-shop-carts.handler.js";
import { CartOwnersReader } from "./domain/ports/cart-owners.reader.js";
import { PrismaCartOwnersReader } from "./infrastructure/prisma-cart-owners.reader.js";
import { AdminOfferedPickupsController } from "./http/admin-offered-pickups.controller.js";
import { MyPickupAddressesController } from "./http/my-pickup-addresses.controller.js";
import { ListCustomerPickupsHandler } from "./application/queries/list-customer-pickups.handler.js";
import { ListMyShopPickupsHandler } from "./application/queries/list-my-shop-pickups.handler.js";
import { GetShelfStockTodayHandler } from "./application/queries/get-shelf-stock-today.handler.js";
import { GetShelfDeliverySourceHandler } from "./application/queries/get-shelf-delivery-source.handler.js";
import { GetStaffShelfStockHandler } from "./application/queries/get-staff-shelf-stock.handler.js";
import { ShelfStockTodayController } from "./http/shelf-stock-today.controller.js";
import { MyShelfStockTodayController } from "./http/my-shelf-stock-today.controller.js";
import { DeliveryDefaultsReader } from "./domain/ports/delivery-defaults.reader.js";
import { PrismaDeliveryDefaultsReader } from "./infrastructure/prisma-delivery-defaults.reader.js";
import { AdminCounterOrderSheetController } from "./http/admin-counter-order-sheet.controller.js";
import { AdminCounterLateToleranceController } from "./http/admin-counter-late-tolerance.controller.js";
import { AdminOrdersController } from "./http/admin-orders.controller.js";
import { AdminShelfDeliverySourceController } from "./http/admin-shelf-delivery-source.controller.js";
import { AdminStaffShelfStockController } from "./http/admin-staff-shelf-stock.controller.js";
import { AdminProductionController } from "./http/admin-production.controller.js";
import { OrdersController } from "./http/orders.controller.js";
import { MyShopCatalogueController } from "./http/my-shop-catalogue.controller.js";
import { MyShopQuoteController } from "./http/my-shop-quote.controller.js";
import { OrderAdmissionController } from "./http/order-admission.controller.js";
import { GetMyOrderAdmissionHandler } from "./application/queries/get-my-order-admission.handler.js";
import { GetGuestOrderAdmissionHandler } from "./application/queries/get-guest-order-admission.handler.js";
import { ReadMyShopCatalogueHandler } from "./application/queries/read-my-shop-catalogue.js";
import { ReadCustomerShelfPricesHandler } from "./application/queries/read-customer-shelf-prices.js";
import { ReadCustomerCataloguePricesHandler } from "./application/queries/read-customer-catalogue-prices.js";
import { ReadCounterParticularShelfPricesHandler } from "./application/queries/read-counter-particular-shelf-prices.js";
import { GetDaySupervisionHandler } from "./application/queries/get-day-supervision.handler.js";
import { DaySupervisionReader } from "./domain/ports/day-supervision.reader.js";
import { PrismaDaySupervisionReader } from "./infrastructure/prisma-day-supervision.reader.js";
import { OrdersDayVersionSource } from "./application/services/orders-day-version.source.js";
import { AllOrdersVersionSource } from "./application/services/all-orders-version.source.js";
import { PruneOrderChangesHandler } from "./application/commands/prune-order-changes.handler.js";
import { OrderChangeVersionReader } from "./domain/ports/order-change-version.reader.js";
import { OrderChangePruner } from "./domain/ports/order-change.pruner.js";
import { PrismaOrderChangeVersionReader } from "./infrastructure/prisma-order-change-version.reader.js";
import { PrismaOrderChangePruner } from "./infrastructure/prisma-order-change.pruner.js";
import { PruneOrderDayChangesHandler } from "./application/commands/prune-order-day-changes.handler.js";
import { OrderDayVersionReader } from "./domain/ports/order-day-version.reader.js";
import { AdminOrderSalesTermsController } from "./http/admin-order-sales-terms.controller.js";
import { OrderSalesTermsRecordReader } from "./domain/ports/order-sales-terms-record.reader.js";
import { PrismaOrderSalesTermsRecordReader } from "./infrastructure/prisma-order-sales-terms-record.reader.js";
import { GetOrderSalesTermsHandler } from "./application/queries/get-order-sales-terms.handler.js";
import { AdminOrderMailsController } from "./http/admin-order-mails.controller.js";
import { OrderExistenceReader } from "./domain/ports/order-existence.reader.js";
import { PrismaOrderExistenceReader } from "./infrastructure/prisma-order-existence.reader.js";
import { ListOrderMailsHandler } from "./application/queries/list-order-mails.handler.js";
import { RingFailedOrderMail } from "./application/handlers/ring-failed-order-mail.handler.js";
import { ShortfallBell } from "./application/services/shortfall-bell.js";
import { OrderDayChangePruner } from "./domain/ports/order-day-change.pruner.js";
import { PrismaOrderDayVersionReader } from "./infrastructure/prisma-order-day-version.reader.js";
import { PrismaOrderDayChangePruner } from "./infrastructure/prisma-order-day-change.pruner.js";
import { AdminSupervisionController } from "./http/admin-supervision.controller.js";
import { AdminDailySummaryController } from "./http/admin-daily-summary.controller.js";

/**
 * Contexte **commandes** : le checkout (panier → `Order` en Postgres) et la
 * liste des commandes d'une entreprise.
 *
 * Autonome : il lit ses garde-fous (rôle + statut d'entreprise) via son propre
 * port plutôt que de dépendre des internes du contexte `account`. Les prix sont
 * résolus par un catalogue semé (jetable jusqu'au sync PIM).
 *
 * Importe `CatalogModule` pour une seule raison, et **temporaire** : le
 * contrôleur de parité compare l'autorité de prix en place au catalogue reçu.
 * Les deux disparaissent ensemble à la bascule.
 */
@Module({
  imports: [
    // La société par son identifiant, gardée sous estampille (garde des commandes).
    CompanySnapshotModule,
    BrandModule,
    PickupAddressesModule,
    DeliveryZonesModule,
    // À qui la livraison est proposée : `CartAdjustments` le refuse au serveur.
    DeliveryAvailabilityModule,
    OrderOpeningModule,
    OrderCutoffsModule,
    OrderWaiversModule,
    // Les CGV en vigueur, figées à la passation (plan des CGV, C4′).
    PlatformContentModule,
    CatalogModule,
    // La caisse passe par LA porte du prix depuis le 2026-09-09, plus par le
    // chargeur : elle avait sa propre chorégraphie, comme les trois autres
    // appelants, et c'est ainsi que deux d'entre eux ont oublié un étage.
    PricerModule,
    // Le point PANIER des promotions (plan des promotions, L5) lit la source,
    // les promotions panier et le journal de l'ombre sous le cache des
    // matériaux de prix — le singleton de ce module.
    PricingModule,
    // Le reste de la vitrine et son verrou, pour la passation sur stock (plan
    // du jour J, lot L4).
    ResupplyModule,
    // La fiche choisie au comptoir est-elle un particulier ? (`ParticularStandingReader`)
    AccountModule,
    // L'application tierce choisie à la saisie du comptoir (`ThirdPartyAppChoices`).
    ThirdPartyAppsModule,
    // Le réglage des fiches du comptoir (`CounterFichePromotionAudience`).
    PromotionsModule,
  ],
  controllers: [
    ...CUSTOMER_CANCELLATION_CONTROLLERS,
    // Modifier une commande (voir `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification »).
    ...ORDER_REVISION_CONTROLLERS,
    ...CARD_INCREASE_CONTROLLERS,
    ...ORDER_SHORTFALL_CONTROLLERS,
    ...ORDER_BUDGET_COMMITMENT_CONTROLLERS,
    ...ORDER_EXTERNAL_ORDER_NUMBER_CONTROLLERS,
    ...ORDER_INVOICE_SEPARATION_CONTROLLERS,
    ...ORDER_REVIEW_CONTROLLERS,
    ...ORDER_SHORTFALL_REFUND_CONTROLLERS,
    OrdersController,
    MyShopCatalogueController,
    MyShopQuoteController,
    // « Puis-je commander ? » — exemptions à la fermeture (2026-10-26).
    OrderAdmissionController,
    CompanyOrdersController,
    // AVANT `AdminOrdersController` : son `GET :id` avalerait le chemin.
    AdminShelfDeliverySourceController,
    AdminStaffShelfStockController,
    AdminOrdersController,
    AdminOrderEstimatesController,
    // « Voir pour un client » de la page « Qui commande » (qui-commande.md, § 6).
    AdminOrderingGridController,
    ...ORDER_BACKORDER_CONTROLLERS,
    ...ORDER_PLANNED_RECOVERY_CONTROLLERS,
    // La commande d'un particulier notée au comptoir, réglée à la caisse de la boutique.
    AdminCounterParticularOrdersController,
    AdminCounterParticularHistoryController,
    AdminOfferedParticularOrdersController,
    AdminCounterNoShowController,
    AdminCounterThirdPartyReferenceController,
    AdminCounterOrderSheetController,
    AdminCounterLateToleranceController,
    AdminCounterAccountCeilingController,
    AdminOrderSalesTermsController,
    AdminOrderMailsController,
    AdminProductionController,
    AdminOrderDraftsController,
    AdminParticularOrderDraftsController,
    AdminOpenShopCartsController,
    // Les points de retrait par clientèle (2026-10-15) : la caisse les filtre,
    // la liste aussi — client reconnu, et équipe pour un client choisi.
    AdminOfferedPickupsController,
    MyPickupAddressesController,
    ShelfStockTodayController,
    MyShelfStockTodayController,
    AdminCatalogController,
    // Les commandes à régler par carte, vues de la comptabilité (plan liens de
    // paiement §2a) : la commande vit ici, la ressource est `b2b_accounting`.
    AdminOrderPaymentLinksController,
    // Les bons d'EXEMPLE de la planche des documents (Comptabilité, 2026-10-20).
    AdminOrderSheetSpecimensController,
    AdminOrderSummarySpecimenController,
    // La Supervision du jour, sous sa propre ressource `b2b_supervision` :
    // elle lit les commandes d'ici, mais ne les ouvre pas.
    AdminSupervisionController,
    // La Synthèse du jour du commercial : lecture des commandes, `b2b_orders`.
    AdminDailySummaryController,
    // La seule surface PUBLIQUE de ce contexte. Rangée avec les autres parce
    // qu'elle tarife un panier — c'est un sujet de commande, pas de catalogue —
    // et son absence de jeton est écrite dans son en-tête, pas dans sa place.
    ShopQuoteController,
    // Murée, elle : un panier a un propriétaire. Rangée près de la vitrine
    // parce qu'elle sert le même écran, pas parce qu'elle a le même public.
    // Porte machine-à-machine (jeton du Cron Trigger), pas une surface staff :
    // le rappel horaire des liens de paiement non réglés (plan d'abandon, Q6).
    SettlementRemindersController,
    // Porte machine, elle aussi : l'expiration des commandes boutique non
    // réglées, au cron de rafraîchissement (plan commandes non réglées, §4.5).
    UnsettledShopOrdersController,
    // La commande SANS compte (architecture-commande-sans-compte.md, §6) : ouverte le
    // 2026-10-11, Hugo ayant tranché que le visiteur paie le prix et la TVA
    // d'un particulier connecté — ce que `OrderDrafting` sans société calcule.
    ShopOrdersController,
  ],
  providers: [
    // Le port d'une commande neuve suit toujours la marchandise, au prorata.
    { provide: OrderDeliveryVatReader, useClass: ProrataDeliveryVatReader },
    OrderDrafting,
    // Le public des promotions d'une fiche saisie par l'équipe (plan-fiche-comptoir-et-promotions.md).
    CounterFichePromotionBuyer,
    OrderCutoffNotice,
    // L'arrêt du plan opposé à la passation (lot O3) ; ses deux ports viennent
    // du fournil par `ProductionDeskFeedModule`.
    OrderPlanGate,
    ShelfCircuit,
    ShelfRevising,
    // Le réglage « jour même » (§8.3), lu sur le réglage de l'heure limite.
    { provide: SameDayOrderReader, useClass: SettingsSameDayOrderReader },
    // Le garde des opérations datées, partagé par la caisse et les deux devis.
    OrderOperations,
    OrderLinePricing,
    CartAdjustments,
    BasketPromotions,
    DeliveryFeePromotions,
    CustomerAudiences,
    ListCustomerPickupsHandler,
    ListMyShopPickupsHandler,
    GetShelfStockTodayHandler,
    GetShelfDeliverySourceHandler,
    GetStaffShelfStockHandler,
    OrderIntake,
    GetMyOrderAdmissionHandler,
    GetGuestOrderAdmissionHandler,
    PlaceOrderHandler,
    // Ce que les paniers récurrents déclarent et que le commerce implémente
    // (`recurring/channels/commerce/`), relié par `appBootstrap/wiring/recurring/recurring-feed.module.ts`.
    UnattendedOrderPlacement,
    { provide: UnattendedOrdering, useExisting: UnattendedOrderPlacement },
    RecurringOccurrencePlacement,
    CommercePlannedColumnPlacement,
    OrdersBasketSalesTerms,
    CommercePlannedBasketCheck,
    { provide: PlannedOrderingGates, useClass: CommercePlannedOrderingGates },
    { provide: OccurrenceOrderReader, useClass: PrismaOccurrenceOrderReader },
    { provide: PlannedColumnOrderReader, useClass: PrismaPlannedColumnOrderReader },
    PlaceOrderForCustomerHandler,
    PlaceParticularOrderAtCounterHandler,
    PlaceOfferedParticularOrderHandler,
    AbandonOrderHandler,
    // Le paiement par carte, par le bloc `card-payment` (plan M2, lot P0.c2) :
    // les gestes du commerce sur le premier paiement, l'adoption d'une
    // intention d'avant le bloc, et l'implémentation `order` du canal retour
    // — reliée par `appBootstrap/wiring/payment/card-payment-feed.module.ts`.
    OrderCardPayments,
    { provide: OrderCardCancellation, useExisting: OrderCardPayments },
    { provide: OrderCardRetrieval, useExisting: OrderCardPayments },
    { provide: OrderCardAdoption, useExisting: OrderCardPayments },
    AdoptOrderPaymentHandler,
    { provide: OrderCardStandingReader, useClass: PrismaOrderCardStandingReader },
    OrderSubjectSettlement,
    // L'issue d'un remboursement par carte, rendue par `card-payment` au canal
    // (plan M2, lot P1.b) : la vue, les faits et le journal de la commande.
    OrderRefundOutcomes,
    { provide: OrderRefundStatusWriter, useClass: PrismaOrderRefundStatusWriter },
    // L'annulation par l'équipe (doc `documentation/commandes/annulation/annulation-par-le-staff.md`,
    // C3) : le geste, son courriel, et ses deux ports — lire et écrire (ISP).
    // Le guichet du fournil vient de `ProductionDeskFeedModule`.
    CancelOrderHandler,
    // Lot C6 : le noyau, extrait du geste staff, partagé avec le client.
    OrderCancellation,
    // Plan A1 : retirer la commande du fournil, puis du colisage.
    OrderWorkshopWithdrawal,
    // Plan A2 : réviser les quantités au fournil, puis au colisage.
    OrderWorkshopRevision,
    ...CUSTOMER_CANCELLATION_PROVIDERS,
    ...OBSERVED_CANCELLATION_PROVIDERS,
    ...DELIVERED_SUPPLEMENT_PROVIDERS,
    ...ORDER_REVISION_PROVIDERS,
    ...CARD_INCREASE_PROVIDERS,
    ...ORDER_SHORTFALL_PROVIDERS,
    ...ORDER_BACKORDER_PROVIDERS,
    ...ORDER_PLANNED_RECOVERY_PROVIDERS,
    ...ORDER_BUDGET_COMMITMENT_PROVIDERS,
    ...ORDER_EXTERNAL_ORDER_NUMBER_PROVIDERS,
    ...ORDER_INVOICE_SEPARATION_PROVIDERS,
    ...ORDER_REVIEW_PROVIDERS,
    VoucherRestitutionRefusal,
    // Lot C5 : la règle d'annulation et l'engagement comptable — le port est
    // relié par `appBootstrap/wiring/lafoliecoffee/account-order-engagement.module.ts`.
    CancellationRule,
    CancellationAllowanceGate,
    CancellationPreview,
    SendOrderCancelledMail,
    { provide: CancellationSubjectReader, useClass: PrismaCancellationSubjectReader },
    { provide: OrderCancellationRepository, useClass: PrismaOrderCancellationRepository },
    { provide: OrderShortfallRepository, useClass: PrismaOrderShortfallRepository },
    { provide: OrderShortfallReader, useClass: PrismaOrderShortfallReader },
    { provide: OrderBillableReader, useClass: PrismaOrderBillableReader },
    ListCompanyOrdersHandler,
    SummarizeCompanyOrdersHandler,
    ExportCompanyOrderSummaryPdfHandler,
    ExportCompanyOrderSummaryCsvHandler,
    ListPersonalOrdersHandler,
    GetOrderHandler,
    GetOrderSheetHandler,
    GetOrderSheetPdfHandler,
    GetAdminOrderSheetPdfHandler,
    GetOrderSheetSpecimenHandler,
    GetOrderSummarySpecimenHandler,
    OrderSheetArchive,
    OrderSheetAttachment,
    // La reprise de la confirmation d'ORD-35, reliée à la liste par `appBootstrap/wiring/platform/post-deploy-operations.module.ts`.
    Ord35SheetOperation,
    // Le logo du bon (plan-bon-public §2.1), lu dans `assets/` comme les polices de la facture.
    // Le logo de la marque, lu par `platform/brand` (plan matrice des
    // allergènes §2) : un seul lecteur pour tous les papiers.
    { provide: OrderSheetLogoSource, useExisting: BrandLogoSource },
    { provide: OrderSheetColorSource, useClass: PrismaOrderSheetColorSource },
    // La même règle, par lot, pour les papiers qui regroupent des commandes
    // (fournil, transfert) : reliée à leurs ports dans `appBootstrap`.
    PrismaOrderPrintColors,
    // La couleur et le QR de l'étiquette d'un sac, lus par le colisage.
    PackingOrderBagLabelReader,
    GetOrderPaymentHandler,
    GetAdminOrderHandler,
    GetOrderReceiptAvailabilityHandler,
    GetOrderHandoverProofHandler,
    GetOrderHandoverProofImageHandler,
    { provide: DeliveryDefaultsReader, useClass: PrismaDeliveryDefaultsReader },
    // Les commandes du fournil (lot T0, 2026-10-13) : la base rend, l'application
    // pose l'échéance depuis le site — `SitedDayOrders` implémente le port.
    { provide: DayOrdersSource, useClass: PrismaDayOrdersSource },
    { provide: OrderCarrierFactsReader, useClass: PrismaOrderCarrierFactsReader },
    { provide: SiteDaySettingsReader, useClass: PrismaSiteDaySettingsReader },
    SiteDeadlines,
    SitedDayOrders,
    // Le transfert interne (lot T1) : l'heure d'arrivée par la même règle, sur
    // les retraits VIVANTS du jour — pas le plan, vide après l'arrêt (2026-10-24).
    { provide: SiteArrivalOrdersReader, useClass: PrismaSiteArrivalOrdersReader },
    CommerceTransferSites,
    // L'heure d'arrivée que le réassort propose (plan de l'heure du réassort, H1).
    CommerceResupplyArrivals,
    PrismaHandoverSubjectReader,
    PrismaPendingOrdersReader,
    // Le compte à rebours du fournil (vagues, V0) : implémente un port de la
    // production, relié dans `appBootstrap`.
    DueThresholds,
    { provide: DeadlineOrdersReader, useClass: PrismaDeadlineOrdersReader },
    OnProductionDayClosed,
    OnProductionDayRetaken,
    // La réouverture d'une journée (2026-10-14) : son abonné, et le seul port
    // qu'il écrit.
    OnProductionDayReopened,
    { provide: OrderPlanRelease, useClass: PrismaOrderPlanRelease },
    // Ce que le bon de livraison lit d'une commande confirmée (plan E1).
    { provide: OrderLinesForDeliveryNote, useClass: PrismaOrderLinesForDeliveryNote },
    // Où en est une commande, vu du BL qui la suit (plan E2) : le geste, puis
    // le réconciliateur.
    { provide: OrderProgressForDeliveryNote, useClass: PrismaOrderProgressForDeliveryNote },
    { provide: OrdersToReconcileDeliveryNotes, useClass: PrismaOrdersToReconcileDeliveryNotes },
    // Le verrou de la commande, que prennent ses écrivains concurrents.
    { provide: OrderLock, useClass: PrismaOrderLock },
    // Plan S2 (la hausse par carte) : le projet, sous le verrou d'`orders`.
    { provide: CardIncreaseProposalRepository, useClass: PrismaCardIncreaseProposalRepository },
    { provide: CardIncreaseProposalReader, useClass: PrismaCardIncreaseProposalReader },
    // Le réveil de l'exécuteur : vide jusqu'au lot S2.c (plan S2, §2.10).
    OrderComplementSettlement,
    // Le bac fermé au colisage — le seul fait « bac fait » depuis K3c.
    OnPackingOrderPacked,
    OnOrderHandedOver,
    GetProductionBatchHandler,
    GetPackingHandler,
    // L'accusé de réception à la passation. 🔴 Il se TAIT quand le règlement est
    // encore en vol (2026-09-17) : une commande carte n'est pas payée quand elle
    // est écrite, et lui annoncer la fournée de demain serait un message faux.
    SendOrderPlacedMail,
    // Le même accusé, quand la carte a répondu OUI. Deux gestes, un seul
    // composeur — et la même clé d'idempotence, donc jamais deux accusés.
    SendOrderSettledMail,
    // Et quand elle a répondu NON. Ce courriel n'existait pas : un refus était
    // écrit dans une colonne que personne ne relisait.
    SendPaymentFailedMail,
    // Le règlement mort à la clôture a son propre courriel ; l'abandon, aucun.
    SendPaymentExpiredMail,
    // Toute révision appliquée hors d'une demande M4 : « votre commande est modifiée ».
    SendOrderRevisedMail,
    // Tout règlement pro qui meurt sonne, quelle qu'en soit la cause (D4).
    RingFailedProSettlement,
    // Le numéro de commande chez le prestataire des cartes, une fois écrite
    // (le-pointage-stripe.md, § 3).
    DescribeCardPaymentOnOrderPlaced,
    { provide: FailedSettlementReader, useClass: PrismaFailedSettlementReader },
    // Les avis au principal (plan-notifications-sous-comptes.md, N2) lisent la
    // commande par ce port, jamais dans ses tables.
    { provide: OrderNoticeSummaryReader, useClass: PrismaOrderNoticeSummaryReader },
    // La clôture tue les règlements en vol de sa journée AVANT de compter
    // (plan d'abandon, Q1, B1) : le port est celui du fournil, relié dans
    // `ProductionFeedModule`.
    PendingSettlementSweep,
    { provide: UnsettledSettlementReader, useClass: PrismaUnsettledSettlementReader },
    SendSettlementRemindersHandler,
    { provide: UnpaidLinkOrderReader, useClass: PrismaUnpaidLinkOrderReader },
    // Une commande boutique non réglée expire à 30 minutes, ou quand le même
    // particulier en passe une autre (plan commandes non réglées, §4.2, §4.4).
    UnsettledShopOrderExpiry,
    ExpireUnsettledShopOrdersHandler,
    ReplaceUnsettledShopOrders,
    { provide: UnsettledShopOrderReader, useClass: PrismaUnsettledShopOrderReader },
    { provide: UnsettledShopOrderCanceller, useClass: PrismaUnsettledShopOrderCanceller },
    // Son prix : une intention restée vivante peut être payée sur une commande
    // annulée. La base ne la rouvre pas ; depuis le lot C4, elle se rembourse
    // toute seule (`ORDER_CARD_REFUND_PROVIDERS`).
    { provide: CancelledOrderPaymentReader, useClass: PrismaCancelledOrderPaymentReader },
    // Le refus d'un remboursement constaté par `card-payment` : la cloche de la commande.
    RingRefundRejected,
    // Lot C4, par `card-payment` depuis P1.c : rembourser une commande payée qu'on annule.
    ...ORDER_CARD_REFUND_PROVIDERS,
    // Le reste d'un départ incomplet payé par carte, remboursé au solde (plan E9, lot E9a).
    ...ORDER_SHORTFALL_REFUND_PROVIDERS,
    // Le composeur de l'accusé, partagé par les deux chemins ci-dessus.
    OrderPlacedMail,
    // Prévient le propriétaire d'une adresse qu'une commande sans compte l'a
    // utilisée (D7). Abonné au MÊME événement que l'accusé de réception, et
    // c'est voulu : l'un écrit à qui commande, l'autre à qui ne commande pas.
    SendGuestOrderNotice,
    SendGuestOrderNoticeOnPaid,
    SendOrderReadyMail,
    // Le composeur du courriel de retrait, partagé par le colisage (qui
    // l'annonce) et par le « Rappel au client » de la Supervision.
    OrderReadyMail,
    // « Votre livraison est en route » (en-route.md) : l'abonné durable du
    // départ d'une tournée (`delivery.round_departed`, DD1).
    DeliveryEnRouteMail,
    MailDeliveryEnRoute,
    ...ORDER_CUSTOMER_NUDGES_PROVIDERS,
    ...ORDER_DAILY_SUMMARY_PROVIDERS,
    ...ORDER_NO_SHOW_PROVIDERS,
    ...ORDER_THIRD_PARTY_REFERENCE_PROVIDERS,
    ...ORDER_LATE_TOLERANCE_PROVIDERS,
    ...ORDER_ITEM_LIMIT_OVERRIDE_PROVIDERS,
    { provide: OrderPaymentLinkReader, useClass: PrismaOrderPaymentLinkReader },
    ListOrdersAwaitingPaymentHandler,
    { provide: DaySupervisionReader, useClass: PrismaDaySupervisionReader },
    GetDaySupervisionHandler,
    // La version par journée (`version-par-journee.md`, V1-V2) : lire et
    // balayer le journal du commerce sont deux ports (ISP).
    OrdersDayVersionSource,
    PruneOrderDayChangesHandler,
    AllOrdersVersionSource,
    PruneOrderChangesHandler,
    { provide: OrderChangeVersionReader, useClass: PrismaOrderChangeVersionReader },
    { provide: OrderChangePruner, useClass: PrismaOrderChangePruner },
    { provide: OrderDayVersionReader, useClass: PrismaOrderDayVersionReader },
    // Les CGV figées sur une commande, pour son détail (plan des CGV, C4).
    { provide: OrderSalesTermsRecordReader, useClass: PrismaOrderSalesTermsRecordReader },
    GetOrderSalesTermsHandler,
    // Les e-mails d'une commande (`le-sujet-des-e-mails.md`, E2) : la
    // commande prouvée, puis le canal du bloc `mail`.
    { provide: OrderExistenceReader, useClass: PrismaOrderExistenceReader },
    ListOrderMailsHandler,
    // Un e-mail de commande non reçu sonne une cloche vers la commande (E4).
    RingFailedOrderMail,
    { provide: OrderDayChangePruner, useClass: PrismaOrderDayChangePruner },
    ResendOrderPaymentLinkHandler,
    { provide: OrderRecipientReader, useClass: PrismaOrderRecipientReader },
    {
      // Les deux origines, extraites de la configuration à la racine de
      // composition. L'abonné dépend du port étroit, pas des trente lectures
      // d'`AppConfig` dont il n'appelle que deux.
      provide: OrderMailOrigins,
      inject: [AppConfig],
      useFactory: (config: AppConfig): OrderMailOrigins => ({
        clientBaseUrl: () => config.clientBaseUrl(),
        adminBaseUrl: () => config.adminBaseUrl(),
      }),
    },
    MarkOrderReadyHandler,
    RecordOrderShortfallHandler,
    ShortfallBell,
    ClearOrderShortfallHandler,
    OnPackingShortfallReported,
    OnPackingShortfallCleared,
    MarkOrderFulfilledHandler,
    ListAdminOrdersHandler,
    GetAdminOrderHistoryHandler,
    ListCatalogHandler,
    ListCustomerSkusHandler,
    ListParticularSkusHandler,
    ListParticularPastOrdersHandler,
    { provide: ParticularPastOrdersReader, useClass: PrismaParticularPastOrdersReader },
    QuoteOrderHandler,
    // Le devis B, sur le chemin de la passation (plan `le-prix-d-un-panier.md`, L3).
    OrderQuoting,
    EstimateOrderForCustomerHandler,
    EstimateParticularOrderAtCounterHandler,
    EstimateOfferedParticularOrderHandler,
    GetClientOrderingFactsHandler,
    ReadMyShopCatalogueHandler,
    ReadCustomerShelfPricesHandler,
    ReadCustomerCataloguePricesHandler,
    ReadCounterParticularShelfPricesHandler,
    ShopCartQuoting,
    // La surtaxe prévue au devis d'une société (plan `le-prix-d-un-panier.md`, T1).
    ForeseenLateFee,
    GuestSignInOffer,
    QuoteShopCartHandler,
    QuoteMyShopCartHandler,
    GetOrderDraftHandler,
    ListOrderDraftSummariesHandler,
    ListOpenShopCartsHandler,
    EmptyOpenShopCartHandler,
    SaveOrderDraftHandler,
    DiscardOrderDraftHandler,
    GetParticularOrderDraftHandler,
    ListParticularOrderDraftsHandler,
    SaveParticularOrderDraftHandler,
    DiscardParticularOrderDraftHandler,
    { provide: OrderGuardReader, useClass: PrismaOrderGuardReader },
    // Le plafond d'un compte ouvert au comptoir et son encours (§ 3.3).
    CounterAccountCeilingCheck,
    { provide: CounterAccountCeilingReader, useClass: PrismaCounterAccountCeilingReader },
    { provide: CounterAccountOutstandingReader, useClass: PrismaCounterAccountOutstandingReader },
    // Le réglage du plafond, posé à l'écran (§ 3.3).
    SetCounterAccountCeilingHandler,
    GetCounterAccountCeilingHandler,
    {
      provide: CounterAccountCeilingSettingRepository,
      useClass: PrismaCounterAccountCeilingSettingRepository,
    },
    {
      provide: CounterAccountCeilingSettingReader,
      useClass: PrismaCounterAccountCeilingSettingReader,
    },
    // Le mur des gestes sur une commande EXISTANTE, héritage du principal
    // compris (`commandes-des-sites.md`) ; distinct de
    // `roleOf`, qui garde la passation et le devis.
    { provide: OrderAccessReader, useClass: PrismaOrderAccessReader },
    { provide: CompanyOrderListReader, useClass: PrismaCompanyOrderListReader },
    { provide: CompanyOrderSummaryReader, useClass: PrismaCompanyOrderSummaryReader },
    { provide: OrderSummaryRequesterReader, useClass: PrismaOrderSummaryRequesterReader },
    { provide: OrderPayerReader, useClass: PrismaOrderPayerReader },
    // Le port étroit du statut, sur la MÊME instance que le garde : la clientèle
    // n'a besoin que de lui, et deux lecteurs du statut n'auraient aucune raison
    // de diverger — donc aucune raison d'exister deux fois.
    { provide: CompanyStatusReader, useExisting: OrderGuardReader },
    { provide: PreferredPickupReader, useClass: PrismaPreferredPickupReader },
    { provide: CustomerSkuReader, useClass: PrismaCustomerSkuReader },
    // Les ventes par jour × article, que la recommandation déclare pour estimer
    // ce que ses suggestions ont fait commander (RS6) : des totaux, aucun client.
    { provide: SuggestedSkuSalesReader, useClass: PrismaSuggestedSkuSalesReader },
    { provide: CoPurchaseReader, useClass: PrismaCoPurchaseReader },
    { provide: PurchaseHistoryReader, useClass: PrismaPurchaseHistoryReader },
    // Les commandes en agrégats par segment, que les audiences déclarent (A1) :
    // une ligne par case, aucun client.
    { provide: AudienceOrderReader, useClass: PrismaAudienceOrderReader },
    { provide: OrderRepository, useClass: PrismaOrderRepository },
    // Le registre des clés de passation : un double clic ne fait qu'une commande.
    { provide: OrderIdempotencyStore, useClass: PrismaOrderIdempotencyStore },
    // La commande **sans compte** — plan `architecture-commande-sans-compte.md`, lot C.
    //
    // Sa route, `ShopOrdersController`, est ouverte depuis le 2026-10-11 (§6).
    PlaceShopOrderHandler,
    // La case des offres à la passation, invité compris (plan de
    // désinscription, C2) : le registre du bloc `mail`, après la validation.
    OrderMarketingConsent,
    { provide: ShopOrderIdempotencyStore, useClass: PrismaShopOrderIdempotencyStore },
    { provide: GuestBuyerRegistrar, useClass: PrismaGuestBuyerRegistrar },
    { provide: GuestOrderNoticeReader, useClass: PrismaGuestOrderNoticeReader },
    { provide: OrderDraftRepository, useClass: PrismaOrderDraftRepository },
    { provide: ParticularOrderDraftRepository, useClass: PrismaParticularOrderDraftRepository },
    { provide: CartOwnersReader, useClass: PrismaCartOwnersReader },
    { provide: OrderReader, useClass: PrismaOrderReader },
    { provide: AdminOrderListReader, useClass: PrismaAdminOrderListReader },
    { provide: AdminOrderAuthorReader, useClass: PrismaAdminOrderAuthorReader },
    { provide: OrderHistoryReader, useClass: PrismaOrderHistoryReader },
    { provide: CompletedOrderReader, useClass: PrismaCompletedOrderReader },
    { provide: VoucherOrderReader, useClass: PrismaVoucherOrderReader },
    { provide: OrderNumberReader, useClass: PrismaOrderNumberReader },
    { provide: OrderPayerNameReader, useClass: PrismaOrderPayerNameReader },
    { provide: SalesExportReader, useClass: PrismaSalesExportReader },
  ],
  // Le catalogue sort d'ici parce que l'écran de tarification en a besoin : il
  // doit résoudre les prix contre l'autorité que la caisse utilise, pas contre
  // une seconde copie. Cf. `PricingAdminModule`.
  exports: [
    Ord35SheetOperation,
    // Le contact et le contenant que le BL du transporteur imprime.
    OrderCarrierFactsReader,
    // La passation d'une échéance et les CGV d'un panier, pour le fil des paniers récurrents.
    RecurringOccurrencePlacement,
    OrdersBasketSalesTerms,
    // Ce que dirait la passation d'un panier planifié, et sa passation, pour le planificateur.
    CommercePlannedBasketCheck,
    CommercePlannedColumnPlacement,
    // La source du journal du commerce, reliée au registre par `appBootstrap/wiring/platform/day-version-sources.module.ts`.
    OrdersDayVersionSource,
    // Le numéro de toutes les commandes, relié au registre au même endroit.
    AllOrdersVersionSource,
    // Les trois adaptateurs que la production consomme par ses ports. Ils
    // sortent d'ici pour être RELIÉS dans la racine de composition, jamais
    // pour être importés par le fournil : le token qu'il connaît est le sien.
    SitedDayOrders,
    CommerceTransferSites,
    // Relié au port du réassort par `appBootstrap/wiring/lafoliecoffee/resupply-arrival-feed.module.ts`.
    CommerceResupplyArrivals,
    PrismaHandoverSubjectReader,
    PrismaPendingOrdersReader,
    PendingSettlementSweep,
    // L'implémentation `order` du canal retour de `card-payment` (plan M2,
    // §3.3), RELIÉE par la racine de composition — le bloc ne l'importe pas.
    OrderSubjectSettlement,
    DueThresholds,
    PrismaOrderPrintColors,
    PackingOrderBagLabelReader,
    // Et le port de lecture des commandes, dont le troisième dépend : il
    // DÉLÈGUE la lecture du sujet de remise plutôt que de recopier son `select`,
    // et Nest doit pouvoir le lui donner là où il est instancié.
    OrderReader,
    // Le mur d'une commande existante, que le signalement d'un problème
    // (`lafoliecoffee/contact`) applique avec `isOrderVisible` : la règle d'accès d'une
    // commande, pas une seconde (`demandes-clients.md`, §6.4 ; héritage du
    // principal (`commandes-des-sites.md`).
    OrderAccessReader,
    // Les commandes définitives, que la fidélité crédite (plan des points,
    // D3) : elle les lit par ce port, jamais dans les tables de la commande.
    CompletedOrderReader,
    // Les commandes qui portent des bons, que le rattrapage de nuit de la
    // fidélité et son écran lisent (plan des points, C5, §11 bis S4, S6).
    VoucherOrderReader,
    // Le numéro reçu sur un devis de période, relié au port de la comptabilité
    // par `appBootstrap/wiring/lafoliecoffee/period-quote-commitment.module.ts` (QD6).
    QuotedCommitmentAccepting,
    // Les numéros des commandes qui ont rapporté des points, que l'historique
    // du client montre (plan des points, E1.1).
    OrderNumberReader,
    // Le nom de qui paie chaque commande, que « À valider » des rattrapages montre.
    OrderPayerNameReader,
    // Les ventes par jour × article, lues par la recommandation (RS6).
    SuggestedSkuSalesReader,
    CoPurchaseReader,
    PurchaseHistoryReader,
    // Les agrégats par segment, lus par les audiences (A1).
    AudienceOrderReader,
    // Les commandes passées d'une période, que l'export des ventes compose
    // (`documentation/commandes/export/plan-export-des-ventes.md`, § 4).
    SalesExportReader,
    // Le résumé d'une commande, que les avis au principal lisent (N2).
    OrderNoticeSummaryReader,
    // Les lignes d'une commande confirmée, que le bon de livraison recopie (plan E1).
    OrderLinesForDeliveryNote,
    // Ce que le bon de livraison suit de la commande (plan E2).
    OrderProgressForDeliveryNote,
    OrdersToReconcileDeliveryNotes,
    ...ORDER_SHORTFALL_EXPORTS,
    ...ORDER_SHORTFALL_REFUND_EXPORTS,
    // L'annulation constatée, que la surcouche de validation de la comptabilité
    // appelle (`le-pointage-et-les-rattrapages.md` V2).
    ObservedOrderClosure,
    DeliveredSupplementDesk,
    DeliveredSupplementPlacing,
    OrderSubstitutionsReader,
    OrderSupplementLinksReader,
    GestureSupplementsReader,
    // Ramener un complément « geste » sur le bon de son origine, depuis la revue du bon remis.
    MovableGestureOrdersReader,
    MovedGestureOrderCanceller,
  ],
})
export class OrdersModule {}
