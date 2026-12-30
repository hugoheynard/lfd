import { AccountModule } from "../account/account.module.js";
import { AdminInvoiceCardLinkController } from "./http/admin-invoice-card-link.controller.js";
import { AdminIssuedInvoicesController } from "./http/admin-issued-invoices.controller.js";
import { AdminCompanyPeriodQuotesController } from "./http/admin-company-period-quotes.controller.js";
import { AdminPeriodQuotesController } from "./http/admin-period-quotes.controller.js";
import { CompanyInvoicesController } from "./http/company-invoices.controller.js";
import { BANK_TRANSFER_CONTROLLERS, BANK_TRANSFER_PROVIDERS } from "./bank-transfer.providers.js";
import { BILLING_MODE_CONTROLLERS, BILLING_MODE_PROVIDERS } from "./billing-mode.providers.js";
import { CARD_GROUPING_CONTROLLERS, CARD_GROUPING_PROVIDERS } from "./card-grouping.providers.js";
import { CARD_INVOICE_PROVIDERS } from "./card-invoice.providers.js";
import { PERIOD_QUOTE_PROVIDERS } from "./period-quote.providers.js";
import { UNCONFIRMED_DELIVERIES_PROVIDERS } from "./unconfirmed-deliveries.providers.js";
import {
  ACCOUNTING_ADJUSTMENTS_CONTROLLERS,
  ACCOUNTING_ADJUSTMENTS_PROVIDERS,
} from "./adjustments/accounting-adjustments.providers.js";
import { MANDATE_BANK_EXPORT_PROVIDERS } from "./mandate-bank-export.providers.js";
import {
  COLLECTION_PROCEDURE_CONTROLLERS,
  COLLECTION_PROCEDURE_PROVIDERS,
} from "./collection-procedure.providers.js";
import {
  ACCOUNT_BANK_EXPORT_CONTROLLERS,
  ACCOUNT_BANK_EXPORT_PROVIDERS,
} from "./account-bank-export.providers.js";
import {
  COLLECTION_TEST_CONTROLLERS,
  COLLECTION_TEST_PROVIDERS,
} from "./collection-test.providers.js";
import { COLLECTION_RETURN_PROVIDERS } from "./collection-return.providers.js";
import { AdminCollectionReturnsController } from "./http/admin-collection-returns.controller.js";
import { ISSUED_INVOICE_PROVIDERS } from "./issued-invoice.providers.js";
import {
  LEDGER_ACCOUNT_CONTROLLERS,
  LEDGER_ACCOUNT_PROVIDERS,
} from "./ledger-account.providers.js";
import { LEDGER_EXPORT_PROVIDERS } from "./ledger-export.providers.js";
import {
  MANUAL_INVOICING_CONTROLLERS,
  MANUAL_INVOICING_PROVIDERS,
} from "./manual-invoicing.providers.js";
import { MANUAL_QUOTE_CONTROLLERS, MANUAL_QUOTE_PROVIDERS } from "./manual-quote.providers.js";
import { PrismaClientRetailSaleReader } from "./retail-sales/infrastructure/prisma-client-retail-sale.reader.js";
import { PrismaOrderRetailSaleReader } from "./retail-sales/infrastructure/prisma-order-retail-sale.reader.js";
import {
  RETAIL_SALES_CONTROLLERS,
  RETAIL_SALES_PROVIDERS,
} from "./retail-sales/retail-sales.providers.js";
import { AdminLedgerExportController } from "./http/admin-ledger-export.controller.js";
import { INVOICE_NOTICE_HOLD_PROVIDERS } from "./invoice-notice-hold.providers.js";
import { Module } from "@nestjs/common";

import { BrandModule } from "../../platform/brand/brand.module.js";
import { CatalogModule } from "../catalog/catalog.module.js";
import { PricerModule } from "../pricing/pricer.module.js";
import { OrdersModule } from "../orders/orders.module.js";
import { DeliveryNotesModule } from "../delivery-notes/delivery-notes.module.js";
import { CancelCollectionBatchHandler } from "./application/commands/cancel-collection-batch.handler.js";
import { RecordCollectionBatchDownloadHandler } from "./application/commands/record-collection-batch-download.handler.js";
import {
  CollectionAssemblyReaders,
  ConstitutionNoticeReaders,
  ConstitutionWriters,
} from "./application/collection-constitution-ports.js";
import { ConstituteCollectionBatchesHandler } from "./application/commands/constitute-collection-batches.handler.js";
import { SendCollectionNotice } from "./application/handlers/send-collection-notice.handler.js";
import { CollectionNoticeSender } from "./application/services/collection-notice-sender.js";
import { BatchNoticeStatesReader } from "./domain/ports/batch-notice-states.reader.js";
import { CollectionNoticeRepository } from "./domain/ports/collection-notice.repository.js";
import { CycleNoticesReader } from "./domain/ports/cycle-notices.reader.js";
import { PayerNoticeContactsReader } from "./domain/ports/payer-notice-contacts.reader.js";
import { PrismaBatchNoticeStatesReader } from "./infrastructure/prisma-batch-notice-states.reader.js";
import { PrismaCollectionNoticeRepository } from "./infrastructure/prisma-collection-notice.repository.js";
import { PrismaCycleNoticesReader } from "./infrastructure/prisma-cycle-notices.reader.js";
import { PrismaPayerNoticeContactsReader } from "./infrastructure/prisma-payer-notice-contacts.reader.js";
import { DepositCollectionBatchHandler } from "./application/commands/deposit-collection-batch.handler.js";
import { RejectCollectionBatchByBankHandler } from "./application/commands/reject-collection-batch-by-bank.handler.js";
import { SettleInvoiceOtherwiseHandler } from "./application/commands/settle-invoice-otherwise.handler.js";
import { SettleOrderOtherwiseHandler } from "./application/commands/settle-order-otherwise.handler.js";
import { ExportCollectionBatchAuditHandler } from "./application/queries/export-collection-batch-audit.handler.js";
import { ExportCollectionBatchFileHandler } from "./application/queries/export-collection-batch-file.handler.js";
import { GetCollectionCycleHandler } from "./application/queries/get-collection-cycle.handler.js";
import { GetCollectionPreviewHandler } from "./application/queries/get-collection-preview.handler.js";
import { GetBillingStatementHandler } from "./application/queries/get-billing-statement.handler.js";
import { BillingStatementReader } from "./domain/ports/billing-statement.reader.js";
import { AdminBillingStatementsController } from "./http/admin-billing-statements.controller.js";
import { PrismaBillingStatementReader } from "./infrastructure/prisma-billing-statement.reader.js";
import { BillingStatementRepository } from "./domain/ports/billing-statement.repository.js";
import { PortfolioBillingReadiness } from "./application/services/portfolio-billing-readiness.js";
import { StatementBuyerReader } from "./domain/ports/statement-buyer.reader.js";
import { InvoiceIssuersReader } from "./domain/ports/invoice-issuers.reader.js";
import { PrismaInvoiceIssuersReader } from "./infrastructure/prisma-invoice-issuers.reader.js";
import { PublicPayerOpener } from "./application/public-payer-opener.js";
import { CounterPayerOpener } from "./application/counter-payer-opener.js";
import { AccountPaymentOpener } from "./application/account-payment-opener.js";
import { PrismaBillingStatementRepository } from "./infrastructure/prisma-billing-statement.repository.js";
import { PrismaStatementBuyerReader } from "./infrastructure/prisma-statement-buyer.reader.js";
import { CancelledOrdersReader } from "./domain/ports/cancelled-orders.reader.js";
import { CollectionBatchReader } from "./domain/ports/collection-batch.reader.js";
import { CollectionBatchRepository } from "./domain/ports/collection-batch.repository.js";
import { CountedLotInputsReader } from "./domain/ports/counted-lot-inputs.reader.js";
import { CollectionCalendarReader } from "./domain/ports/collection-calendar.reader.js";
import { CollectionCandidatesReader } from "./domain/ports/collection-candidates.reader.js";
import { CompanyNamesReader } from "./domain/ports/company-names.reader.js";
import { CollectionLock } from "./domain/ports/collection-lock.js";
import { CollectionBatchLock } from "./domain/ports/collection-batch-lock.js";
import { InvoiceCardLinks } from "./application/services/invoice-card-links.js";
import { InvoicePayLinkOpener } from "./application/services/invoice-pay-link-opener.js";
import { OrderInvoiceRequests } from "./application/services/order-invoice-requests.js";
import { IssuedCreditNotesReader } from "./domain/ports/issued-credit-notes.reader.js";
import { PrismaIssuedCreditNotesReader } from "./infrastructure/prisma-issued-credit-notes.reader.js";
import { LinkedLineCollections } from "./application/services/linked-line-collections.js";
import { LineCollections } from "./domain/ports/line-collections.js";
import { ManualCollectionCandidatesReader } from "./domain/ports/manual-collection-candidates.reader.js";
import { PrismaManualCollectionCandidatesReader } from "./infrastructure/prisma-manual-collection-candidates.reader.js";
import { InvoiceCollectionRepository } from "./domain/ports/invoice-collection.repository.js";
import { OrderCollectionRepository } from "./domain/ports/order-collection.repository.js";
import { OrderNumbersReader } from "./domain/ports/order-numbers.reader.js";
import { RecordedClosureReader } from "./domain/ports/recorded-closure.reader.js";
import { AdminCollectionBatchesController } from "./http/admin-collection-batches.controller.js";
import { ManualQuoteEventQuotes } from "./manual-invoicing/infrastructure/manual-quote-event-quotes.js";
import { AdminMandateBankExportsController } from "./http/admin-mandate-bank-exports.controller.js";
import { CollectionAutopilotController } from "./http/collection-autopilot.controller.js";
import { InvoiceAutopilotController } from "./http/invoice-autopilot.controller.js";
import { RunCollectionAutopilotHandler } from "./application/commands/run-collection-autopilot.handler.js";
import { BusAutomaticCollectionConstituter } from "./application/services/bus-automatic-collection-constituter.js";
import { AutoCollectionEntitiesReader } from "./domain/ports/auto-collection-entities.reader.js";
import { AutomaticCollectionConstituter } from "./domain/ports/automatic-collection-constituter.js";
import { CollectionAutopilotRuns } from "./domain/ports/collection-autopilot-runs.js";
import { LastAutopilotRunReader } from "./domain/ports/last-autopilot-run.reader.js";
import { PrismaAutoCollectionEntitiesReader } from "./infrastructure/prisma-auto-collection-entities.reader.js";
import {
  PrismaCollectionAutopilotRuns,
  PrismaLastAutopilotRunReader,
} from "./infrastructure/prisma-collection-autopilot-runs.js";
import { PrismaAutopilotCoverageReader } from "./infrastructure/prisma-autopilot-coverage.reader.js";
import { AutopilotCoverageReader } from "./domain/ports/autopilot-coverage.reader.js";
import { IssueMonthlyInvoicesHandler } from "./application/commands/issue-monthly-invoices.handler.js";
import { RunInvoiceAutopilotHandler } from "./application/commands/run-invoice-autopilot.handler.js";
import { GetMonthlyInvoicesHandler } from "./application/queries/get-monthly-invoices.handler.js";
import { BusAutomaticMonthlyInvoicer } from "./application/services/bus-automatic-monthly-invoicer.js";
import { AutomaticMonthlyInvoicer } from "./domain/ports/automatic-monthly-invoicer.js";
import { AUTO_INVOICING_PROVIDERS } from "./auto-invoicing.providers.js";
import { AdminAutoInvoicingController } from "./http/admin-auto-invoicing.controller.js";
import { InvoiceAutopilotRuns } from "./domain/ports/invoice-autopilot-runs.js";
import { MonthlyInvoiceOutcomes } from "./domain/ports/monthly-invoice-outcomes.js";
import { MonthlyInvoicesReader } from "./domain/ports/monthly-invoices.reader.js";
import { ClosureBatchesReader } from "./domain/ports/closure-batches.reader.js";
import {
  MonthlyInvoicingReader,
  BillingFollowsReader,
} from "./domain/ports/monthly-invoicing.reader.js";
import { ProcedureInvoicesStep } from "./application/services/procedure-invoices-step.js";
import { ProcedureOrdersReader } from "./domain/ports/procedure-orders.reader.js";
import { PrismaProcedureOrdersReader } from "./infrastructure/prisma-procedure-orders.reader.js";
import { AdminCardInvoicesController } from "./http/admin-card-invoices.controller.js";
import { AdminInvoiceSpecimenController } from "./http/admin-invoice-specimen.controller.js";
import { AdminSepaMandateSpecimensController } from "./http/admin-sepa-mandate-specimens.controller.js";
import { AdminMonthlyInvoicesController } from "./http/admin-monthly-invoices.controller.js";
import { AdminUnconfirmedDeliveriesController } from "./http/admin-unconfirmed-deliveries.controller.js";
import { PrismaQuotedOrdersReader } from "./infrastructure/prisma-quoted-orders.reader.js";
import { PrismaInvoiceAutopilotRuns } from "./infrastructure/prisma-invoice-autopilot-runs.js";
import { PrismaMonthlyInvoiceOutcomes } from "./infrastructure/prisma-monthly-invoice-outcomes.js";
import { PrismaMonthlyInvoicesReader } from "./infrastructure/prisma-monthly-invoices.reader.js";
import { PrismaClosureBatchesReader } from "./infrastructure/prisma-closure-batches.reader.js";
import { PrismaMonthlyInvoicingReader } from "./infrastructure/prisma-monthly-invoicing.reader.js";
import { InvoicingFloorReader } from "./domain/ports/invoicing-floor.reader.js";
import { PrismaInvoicingFloorReader } from "./infrastructure/prisma-invoicing-floor.reader.js";
import { AdminDetachedUnpaidController } from "./http/admin-detached-unpaid.controller.js";
import { CompanyDetachedUnpaidController } from "./http/company-detached-unpaid.controller.js";
import { DetachedUnpaidReader } from "./domain/ports/detached-unpaid.reader.js";
import { UnpaidAccessReader } from "./domain/ports/unpaid-access.reader.js";
import { PrismaDetachedUnpaidReader } from "./infrastructure/prisma-detached-unpaid.reader.js";
import { PrismaUnpaidAccessReader } from "./infrastructure/prisma-unpaid-access.reader.js";
import { GetDetachedUnpaidOrdersHandler } from "./application/queries/get-detached-unpaid-orders.handler.js";
import { GetMyDetachedUnpaidOrdersHandler } from "./application/queries/get-my-detached-unpaid-orders.handler.js";
import { PrismaCollectionBatchReader } from "./infrastructure/prisma-collection-batch.reader.js";
import { PrismaLotDebtorsReader } from "./infrastructure/prisma-lot-debtors.reader.js";
import { LotDebtorsReader } from "./domain/ports/lot-debtors.reader.js";
import { PrismaCollectionBatchRepository } from "./infrastructure/prisma-collection-batch.repository.js";
import { PrismaCollectionCandidatesReader } from "./infrastructure/prisma-collection-candidates.reader.js";
import { PrismaCollectionLock } from "./infrastructure/prisma-collection-lock.js";
import { PrismaCollectionBatchLock } from "./infrastructure/prisma-collection-batch-lock.js";
import {
  PrismaCancelledOrdersReader,
  PrismaOrderNumbersReader,
} from "./infrastructure/prisma-collection-orders.readers.js";
import { PrismaInvoiceCollectionRepository } from "./infrastructure/prisma-invoice-collection.repository.js";
import { PrismaOrderCollectionRepository } from "./infrastructure/prisma-order-collection.repository.js";
import { PrismaOrderBillableAmountsReader } from "./infrastructure/prisma-order-billable-amounts.reader.js";
import { OrderBillableAmountsReader } from "./domain/ports/order-billable-amounts.reader.js";
import { NothingDueRecording } from "./application/services/nothing-due-recording.js";
import { PrismaRecordedClosureReader } from "./infrastructure/prisma-recorded-closure.reader.js";

import { DeclareLegalEntityHandler } from "./application/commands/declare-legal-entity.handler.js";
import { SetMandateDefaultsHandler } from "./application/commands/set-mandate-defaults.handler.js";
import { SetMandateSchemeHandler } from "./application/commands/set-mandate-scheme.handler.js";
import { SetPreNotificationHandler } from "./application/commands/set-pre-notification.handler.js";
import { SetCollectionScheduleHandler } from "./application/commands/set-collection-schedule.handler.js";
import { SetBankCollectionLimitsHandler } from "./application/commands/set-bank-collection-limits.handler.js";
import { SetCollectionProcedureHandler } from "./application/commands/set-collection-procedure.handler.js";
import { SetAutoCollectionHandler } from "./application/commands/set-auto-collection.handler.js";
import { ExportCycleAuditHandler } from "./application/queries/export-cycle-audit.handler.js";
import { ExportCycleDraftHandler } from "./application/queries/export-cycle-draft.handler.js";
import { GetCurrentBillingCycleHandler } from "./application/queries/get-current-billing-cycle.handler.js";
import { ExportCycleStatementHandler } from "./application/queries/export-cycle-statement.handler.js";
import { GetCycleStatementHandler } from "./application/queries/get-cycle-statement.handler.js";
import { ExportInvoiceDossierHandler } from "./application/queries/export-invoice-dossier.handler.js";
import { GetInvoiceDossierHandler } from "./application/queries/get-invoice-dossier.handler.js";
import { ListStatementCyclesHandler } from "./application/queries/list-statement-cycles.handler.js";
import { GetMandateSchemeUsageHandler } from "./application/queries/get-mandate-scheme-usage.handler.js";
import { ExportSampleMandateHandler } from "./application/queries/export-sample-mandate.handler.js";
import { GetSepaMandateSpecimenHandler } from "./application/queries/get-sepa-mandate-specimen.handler.js";
import { GetLegalEntityHandler } from "./application/queries/get-legal-entity.handler.js";
import { ListLegalEntitiesHandler } from "./application/queries/list-legal-entities.handler.js";
import { BillableOrdersReader } from "./domain/ports/billable-orders.reader.js";
import { MandateDateHolderReader } from "./domain/ports/mandate-date-holder.reader.js";
import { CreditorReader } from "./domain/ports/creditor.reader.js";
import { CycleOrdersReader } from "./domain/ports/cycle-orders.reader.js";
import { InvoiceDossierReader } from "./domain/ports/invoice-dossier.reader.js";
import { StatementBillingReader } from "./domain/ports/statement-billing.reader.js";
import { LegalEntityReader } from "./domain/ports/legal-entity.reader.js";
import { EntityCollectionSettingsRepository } from "./domain/ports/entity-collection-settings.repository.js";
import { PrismaEntityCollectionSettingsRepository } from "./infrastructure/prisma-entity-collection-settings.repository.js";
import { AdminBillingCycleController } from "./http/admin-billing-cycle.controller.js";
import { AdminCycleStatementsController } from "./http/admin-cycle-statements.controller.js";
import { AdminInvoiceDossiersController } from "./http/admin-invoice-dossiers.controller.js";
import { AdminLegalEntitiesController } from "./http/admin-legal-entities.controller.js";
import { AdminLegalEntityBankingController } from "./http/admin-legal-entity-banking.controller.js";
import { AdminLegalEntityDocumentsController } from "./http/admin-legal-entity-documents.controller.js";
import { PrismaBillableOrdersReader } from "./infrastructure/prisma-billable-orders.reader.js";
import { PrismaCycleOrdersReader } from "./infrastructure/prisma-cycle-orders.reader.js";
import { PrismaInvoiceDossierReader } from "./infrastructure/prisma-invoice-dossier.reader.js";
import { PrismaStatementBillingReader } from "./infrastructure/prisma-statement-billing.reader.js";
import { PrismaCreditorReader } from "./infrastructure/prisma-creditor.reader.js";
import { ComposedLegalEntityReader } from "./infrastructure/composed-legal-entity.reader.js";
import { AccountOrderEngaging } from "./application/services/account-order-engaging.js";
import { AccountOrderRevaluing } from "./application/services/account-order-revaluing.js";
import { AccountOrderSettling } from "./application/services/account-order-settling.js";
import { OrderEngagementReader } from "./domain/ports/order-engagement.reader.js";
import { OrderRowsLock } from "./domain/ports/order-rows-lock.js";
import { OrderBudgetCommitmentsReader } from "./domain/ports/order-budget-commitments.reader.js";
import { OrderExternalNumbersReader } from "./domain/ports/order-external-numbers.reader.js";
import { PayerCommitmentRequirementsReader } from "./domain/ports/payer-commitment-requirements.reader.js";
import {
  PrismaOrderBudgetCommitmentsReader,
  PrismaPayerCommitmentRequirementsReader,
} from "./infrastructure/prisma-order-budget-commitments.readers.js";
import { PrismaOrderEngagementReader } from "./infrastructure/prisma-order-engagement.reader.js";
import { PrismaOrderExternalNumbersReader } from "./infrastructure/prisma-order-external-numbers.reader.js";
import { PrismaOrderRowsLock } from "./infrastructure/prisma-order-rows-lock.js";
import { CompanySnapshotModule } from "../shared/company-snapshot/company-snapshot.module.js";

/**
 * Contexte **comptabilité** — ce que l'application facture et encaisse au nom
 * d'une entité émettrice.
 *
 * La société elle-même (identité, compte créancier, logo, gel du titulaire)
 * est au bloc `legal-entities`, que ce contexte lit par son canal. Restent ici
 * la fiche d'écran composée, la déclaration (avec la facturation et les
 * réglages du prélèvement de l'entité) et ces réglages.
 *
 * `CreditorReader` est le port de LECTURE de l'émetteur que d'autres contextes
 * consomment : il rend une copie figée. Le logo se lit au canal du bloc
 * `legal-entities` (`EntityLogo`), que son module global résout partout.
 *
 * `DocumentStore` n'est pas déclaré ici : il vient de `ContextModule`, qui est
 * `@Global` et décide du bucket à la racine de composition. Un contexte métier
 * ne choisit pas le bucket dans lequel il écrit.
 */
@Module({
  // L'annulation constatée et le numéro d'une commande, que la validation à
  // deux des rattrapages appelle (`le-pointage-et-les-rattrapages.md`) :
  // `OrdersModule` n'importe pas la comptabilité, il n'y a pas de cycle. Le
  // guichet du livré corrigé (§ 34) vient des bons de livraison, qui
  // n'importent pas la comptabilité non plus.
  // `AccountModule` publie qui est un de nos restaurants ; il n'importe pas la
  // comptabilité non plus.
  // `BrandModule` porte le logo du reçu d'une vente à un particulier.
  imports: [
    AccountModule,
    BrandModule,
    CompanySnapshotModule,
    OrdersModule,
    DeliveryNotesModule,
    // Les articles du catalogue dans la facture libre, au prix de l'acheteur.
    CatalogModule,
    PricerModule,
  ],
  controllers: [
    AdminCollectionReturnsController,
    // Trois surfaces de l'application sur l'adresse des entités, à côté de
    // celles du bloc `legal-entities` : la fiche et la déclaration, les
    // réglages du prélèvement, la fiche de mandat. Les chemins ne se
    // recouvrent pas, donc l'ordre ne décide de rien.
    AdminLegalEntitiesController,
    AdminLegalEntityBankingController,
    AdminAutoInvoicingController,
    AdminLegalEntityDocumentsController,
    AdminBillingCycleController,
    AdminCycleStatementsController,
    AdminInvoiceDossiersController,
    AdminCollectionBatchesController,
    AdminMandateBankExportsController,
    CollectionAutopilotController,
    InvoiceAutopilotController,
    AdminMonthlyInvoicesController,
    AdminUnconfirmedDeliveriesController,
    AdminCardInvoicesController,
    AdminInvoiceSpecimenController,
    AdminSepaMandateSpecimensController,
    AdminBillingStatementsController,
    AdminDetachedUnpaidController,
    CompanyDetachedUnpaidController,
    AdminIssuedInvoicesController,
    AdminInvoiceCardLinkController,
    AdminLedgerExportController,
    AdminPeriodQuotesController,
    AdminCompanyPeriodQuotesController,
    CompanyInvoicesController,
    ...BILLING_MODE_CONTROLLERS,
    ...CARD_GROUPING_CONTROLLERS,
    ...BANK_TRANSFER_CONTROLLERS,
    ...LEDGER_ACCOUNT_CONTROLLERS,
    ...MANUAL_INVOICING_CONTROLLERS,
    ...MANUAL_QUOTE_CONTROLLERS,
    ...COLLECTION_PROCEDURE_CONTROLLERS,
    ...COLLECTION_TEST_CONTROLLERS,
    ...ACCOUNT_BANK_EXPORT_CONTROLLERS,
    ...ACCOUNTING_ADJUSTMENTS_CONTROLLERS,
    ...RETAIL_SALES_CONTROLLERS,
  ],
  providers: [
    // La facturation et le prélèvement de l'entité : deux agrégats de
    // l'application, sous leur propre version (`plan-legal-entities.md`, § 2.2, § 2.3).
    {
      provide: EntityCollectionSettingsRepository,
      useClass: PrismaEntityCollectionSettingsRepository,
    },
    { provide: LegalEntityReader, useClass: ComposedLegalEntityReader },
    { provide: CreditorReader, useClass: PrismaCreditorReader },
    { provide: BillableOrdersReader, useClass: PrismaBillableOrdersReader },
    { provide: CycleOrdersReader, useClass: PrismaCycleOrdersReader },
    // Le dossier de facturation simulé (plan `simulateur-dossier-de-facturation.md`).
    { provide: InvoiceDossierReader, useClass: PrismaInvoiceDossierReader },
    { provide: StatementBillingReader, useClass: PrismaStatementBillingReader },
    // Le lot de prélèvement figé (plan `lot-de-prelevement-fige.md`).
    { provide: CollectionCandidatesReader, useClass: PrismaCollectionCandidatesReader },
    // Le compte des clients rejoue le lot avec SES lectures (prelevement-sepa § 12 bis).
    { provide: CountedLotInputsReader, useExisting: CollectionCandidatesReader },
    { provide: CollectionCalendarReader, useExisting: CollectionCandidatesReader },
    { provide: CompanyNamesReader, useExisting: CollectionCandidatesReader },
    { provide: RecordedClosureReader, useClass: PrismaRecordedClosureReader },
    { provide: CollectionBatchRepository, useClass: PrismaCollectionBatchRepository },
    { provide: OrderCollectionRepository, useClass: PrismaOrderCollectionRepository },
    // Les factures libres au prélèvement, suivies par facture (plan-facture-libre-au-prelevement.md).
    { provide: InvoiceCollectionRepository, useClass: PrismaInvoiceCollectionRepository },
    { provide: LineCollections, useClass: LinkedLineCollections },
    {
      provide: ManualCollectionCandidatesReader,
      useClass: PrismaManualCollectionCandidatesReader,
    },
    { provide: CollectionBatchReader, useClass: PrismaCollectionBatchReader },
    // Les débiteurs des lots, pour l'onglet 3 de la procédure (P4 révisé).
    { provide: LotDebtorsReader, useClass: PrismaLotDebtorsReader },
    { provide: CollectionLock, useClass: PrismaCollectionLock },
    { provide: CollectionBatchLock, useClass: PrismaCollectionBatchLock },
    // L'arrêté de facturation figé (plan `le-prelevement-suit-la-facture.md`).
    { provide: BillingStatementRepository, useClass: PrismaBillingStatementRepository },
    { provide: StatementBuyerReader, useClass: PrismaStatementBuyerReader },
    PortfolioBillingReadiness,
    { provide: InvoiceIssuersReader, useClass: PrismaInvoiceIssuersReader },
    PublicPayerOpener,
    AccountPaymentOpener,
    CounterPayerOpener,
    { provide: BillingStatementReader, useClass: PrismaBillingStatementReader },
    { provide: CancelledOrdersReader, useClass: PrismaCancelledOrdersReader },
    // L'annulation d'une commande au compte (doc `documentation/commandes/annulation/annulation-par-le-staff.md`,
    // C5) : l'ordre unique des verrous de lignes, et la réponse à la commande.
    { provide: OrderRowsLock, useClass: PrismaOrderRowsLock },
    { provide: OrderBudgetCommitmentsReader, useClass: PrismaOrderBudgetCommitmentsReader },
    { provide: OrderExternalNumbersReader, useClass: PrismaOrderExternalNumbersReader },
    {
      provide: PayerCommitmentRequirementsReader,
      useClass: PrismaPayerCommitmentRequirementsReader,
    },
    { provide: OrderEngagementReader, useClass: PrismaOrderEngagementReader },
    AccountOrderEngaging,
    AccountOrderRevaluing,
    AccountOrderSettling,
    { provide: OrderNumbersReader, useClass: PrismaOrderNumbersReader },
    // La facture émise (plan `facture-emise.md`).
    { provide: IssuedCreditNotesReader, useClass: PrismaIssuedCreditNotesReader },
    // La seule porte par laquelle l'application demande une pièce (§ 3.3).
    OrderInvoiceRequests,
    // La facture à payer par carte : son lien s'ouvre à l'émission, ses pages le lisent
    // (`plan-facture-payee-par-lien.md`, I2).
    InvoicePayLinkOpener,
    InvoiceCardLinks,
    // Le bon à zéro reçoit sa ligne `nothing_due` à l'émission (plan des commandes à zéro, § 2.1).
    { provide: OrderBillableAmountsReader, useClass: PrismaOrderBillableAmountsReader },
    NothingDueRecording,
    // La facture du mois, et le lot qui encaisse des factures (E4).
    { provide: MonthlyInvoicingReader, useClass: PrismaMonthlyInvoicingReader },
    // L'onglet « Factures » de la procédure lit les mêmes suivis (2026-10-24).
    { provide: BillingFollowsReader, useExisting: MonthlyInvoicingReader },
    { provide: ProcedureOrdersReader, useClass: PrismaProcedureOrdersReader },
    ProcedureInvoicesStep,
    { provide: InvoicingFloorReader, useClass: PrismaInvoicingFloorReader },
    { provide: MonthlyInvoiceOutcomes, useClass: PrismaMonthlyInvoiceOutcomes },
    { provide: MonthlyInvoicesReader, useClass: PrismaMonthlyInvoicesReader },
    { provide: ClosureBatchesReader, useClass: PrismaClosureBatchesReader },
    { provide: InvoiceAutopilotRuns, useClass: PrismaInvoiceAutopilotRuns },
    { provide: AutomaticMonthlyInvoicer, useClass: BusAutomaticMonthlyInvoicer },
    ...AUTO_INVOICING_PROVIDERS,
    IssueMonthlyInvoicesHandler,
    RunInvoiceAutopilotHandler,
    GetMonthlyInvoicesHandler,
    // L'avis de prélèvement (plan `prelevement-automatique.md`, PA2).
    { provide: CollectionNoticeRepository, useClass: PrismaCollectionNoticeRepository },
    { provide: CycleNoticesReader, useClass: PrismaCycleNoticesReader },
    { provide: BatchNoticeStatesReader, useClass: PrismaBatchNoticeStatesReader },
    { provide: PayerNoticeContactsReader, useClass: PrismaPayerNoticeContactsReader },
    CollectionNoticeSender,
    SendCollectionNotice,
    ...ISSUED_INVOICE_PROVIDERS,
    ...LEDGER_EXPORT_PROVIDERS,
    ...LEDGER_ACCOUNT_PROVIDERS,
    ...MANUAL_INVOICING_PROVIDERS,
    ...MANUAL_QUOTE_PROVIDERS,
    ...INVOICE_NOTICE_HOLD_PROVIDERS,
    ...CARD_INVOICE_PROVIDERS,
    ...RETAIL_SALES_PROVIDERS,
    ...CARD_GROUPING_PROVIDERS,
    ...PERIOD_QUOTE_PROVIDERS,
    ...UNCONFIRMED_DELIVERIES_PROVIDERS,
    ...ACCOUNTING_ADJUSTMENTS_PROVIDERS,
    ...BILLING_MODE_PROVIDERS,
    ...BANK_TRANSFER_PROVIDERS,
    ...MANDATE_BANK_EXPORT_PROVIDERS,
    ...COLLECTION_PROCEDURE_PROVIDERS,
    ...ACCOUNT_BANK_EXPORT_PROVIDERS,
    ...COLLECTION_RETURN_PROVIDERS,
    // Le prélèvement d'essai et nos établissements (`prelevement-sepa.md` § 7 bis).
    ...COLLECTION_TEST_PROVIDERS,
    // La constitution automatique (PA3).
    { provide: CollectionAutopilotRuns, useClass: PrismaCollectionAutopilotRuns },
    { provide: LastAutopilotRunReader, useClass: PrismaLastAutopilotRunReader },
    { provide: AutopilotCoverageReader, useClass: PrismaAutopilotCoverageReader },
    { provide: AutoCollectionEntitiesReader, useClass: PrismaAutoCollectionEntitiesReader },
    { provide: AutomaticCollectionConstituter, useClass: BusAutomaticCollectionConstituter },
    RunCollectionAutopilotHandler,
    // Les impayés d'un site détaché (sous-comptes §2.1 quater).
    { provide: DetachedUnpaidReader, useClass: PrismaDetachedUnpaidReader },
    { provide: UnpaidAccessReader, useClass: PrismaUnpaidAccessReader },
    GetDetachedUnpaidOrdersHandler,
    GetMyDetachedUnpaidOrdersHandler,
    ConstituteCollectionBatchesHandler,
    CollectionAssemblyReaders,
    ConstitutionNoticeReaders,
    ConstitutionWriters,
    CancelCollectionBatchHandler,
    RecordCollectionBatchDownloadHandler,
    DepositCollectionBatchHandler,
    RejectCollectionBatchByBankHandler,
    SettleOrderOtherwiseHandler,
    SettleInvoiceOtherwiseHandler,
    GetCollectionCycleHandler,
    GetCollectionPreviewHandler,
    GetBillingStatementHandler,
    ExportCollectionBatchFileHandler,
    ExportCollectionBatchAuditHandler,
    DeclareLegalEntityHandler,
    SetMandateDefaultsHandler,
    SetMandateSchemeHandler,
    SetPreNotificationHandler,
    SetCollectionScheduleHandler,
    SetBankCollectionLimitsHandler,
    SetAutoCollectionHandler,
    SetCollectionProcedureHandler,
    ListLegalEntitiesHandler,
    GetLegalEntityHandler,
    GetMandateSchemeUsageHandler,
    ExportSampleMandateHandler,
    GetSepaMandateSpecimenHandler,
    GetCurrentBillingCycleHandler,
    ExportCycleDraftHandler,
    ExportCycleAuditHandler,
    ListStatementCyclesHandler,
    GetCycleStatementHandler,
    ExportCycleStatementHandler,
    GetInvoiceDossierHandler,
    ExportInvoiceDossierHandler,
  ],
  // `CreditorReader` sort pour l'aperçu de mandat d'un client (`payments`),
  // qui dessine le MÊME document que la fiche d'exemple ; le logo, lui, se lit
  // au canal `EntityLogo` du bloc `legal-entities`.
  // `AccountOrderEngaging` sort pour la commande, qui le reçoit sous SES
  // tokens (`appBootstrap/wiring/lafoliecoffee/account-order-engagement.module.ts`).
  // `PublicPayerOpener` sort pour l'activation d'un organisme public, qui le
  // reçoit sous le token d'`account` (`appBootstrap/wiring/lafoliecoffee/public-payer-opening.module.ts`) ;
  // `CounterPayerOpener` de même pour l'ouverture d'un compte au comptoir
  // (`appBootstrap/wiring/lafoliecoffee/counter-payer-opening.module.ts`), et
  // `AccountPaymentOpener` pour l'accord du paiement au compte
  // (`appBootstrap/wiring/lafoliecoffee/account-payment-opening.module.ts`).
  exports: [
    PublicPayerOpener,
    AccountPaymentOpener,
    CounterPayerOpener,
    CreditorReader,
    // « La banque connaît-elle déjà ce mandat ? », avant de corriger sa date.
    MandateDateHolderReader,
    AccountOrderEngaging,
    AccountOrderRevaluing,
    AccountOrderSettling,
    // « Cette commande a-t-elle sa vente enregistrée ? », pour l'écrivain du solde.
    PrismaOrderRetailSaleReader,
    // « Ce client a-t-il un reçu pour cette commande ? », pour son détail.
    PrismaClientRetailSaleReader,
    // « Ce client est-il facturable ? », pour l'export des comptes clients
    // (`appBootstrap/wiring/lafoliecoffee/customers-export.module.ts`).
    PortfolioBillingReadiness,
    // Les avoirs émis d'une période, que l'export des ventes compose
    // (`documentation/commandes/export/plan-export-des-ventes.md`, § 3.4).
    IssuedCreditNotesReader,
    // Le devis en attente d'une commande, que la correction d'engagement lit
    // (`appBootstrap/wiring/lafoliecoffee/period-quote-commitment.module.ts`, QD2).
    PrismaQuotedOrdersReader,
    // Le devis libre rattaché à un événement, pour son canal
    // (`appBootstrap/wiring/events/events-commerce-feed.module.ts`).
    ManualQuoteEventQuotes,
  ],
})
export class AccountingModule {}
