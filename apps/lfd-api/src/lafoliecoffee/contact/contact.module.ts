import { Module } from "@nestjs/common";

import { AccountModule } from "../account/account.module.js";
import { OrdersModule } from "../orders/orders.module.js";
import { ApplyOrderChangeHandler } from "./application/commands/apply-order-change.handler.js";
import { RefuseOrderChangeHandler } from "./application/commands/refuse-order-change.handler.js";
import { RequestOrderChangeHandler } from "./application/commands/request-order-change.handler.js";
import { GetMyOrderChangeRequestHandler } from "./application/queries/get-my-order-change-request.handler.js";
import { QuoteOrderChangeHandler } from "./application/queries/quote-order-change.handler.js";
import { ChangeableOrderReader } from "./domain/ports/changeable-order.reader.js";
import { OrderChangeApplier } from "./domain/ports/order-change.applier.js";
import { OrderChangeQuoter } from "./domain/ports/order-change.quoter.js";
import { OrderChangeRequestReader } from "./domain/ports/order-change-request.reader.js";
import { AdminOrderChangeRequestsController } from "./http/admin-order-change-requests.controller.js";
import { MyOrderChangeRequestsController } from "./http/my-order-change-requests.controller.js";
import { BusOrderChangeApplier } from "./infrastructure/bus-order-change.applier.js";
import { BusOrderChangeQuoter } from "./infrastructure/bus-order-change.quoter.js";
import { OrderChangeableOrderReader } from "./infrastructure/order-changeable-order.reader.js";
import { PrismaOrderChangeRequestReader } from "./infrastructure/prisma-order-change-request.reader.js";
import { AnonymizeCustomerRequestsHandler } from "./application/commands/anonymize-customer-requests.handler.js";
import { ArchiveContactPhoneHandler } from "./application/commands/archive-contact-phone.handler.js";
import { ArchiveRequestReasonHandler } from "./application/commands/archive-request-reason.handler.js";
import { CreateContactPhoneHandler } from "./application/commands/create-contact-phone.handler.js";
import { CreateRequestReasonHandler } from "./application/commands/create-request-reason.handler.js";
import { MarkCustomerRequestHandledHandler } from "./application/commands/mark-customer-request-handled.handler.js";
import { ReportOrderProblemHandler } from "./application/commands/report-order-problem.handler.js";
import { ReviseContactPhoneHandler } from "./application/commands/revise-contact-phone.handler.js";
import { ReviseRequestReasonHandler } from "./application/commands/revise-request-reason.handler.js";
import { SendContactMessageHandler } from "./application/commands/send-contact-message.handler.js";
import { UpdateContactSettingsHandler } from "./application/commands/update-contact-settings.handler.js";
import { OrderChangeAppliedMail } from "./application/services/order-change-applied-mail.service.js";
import { OrderChangeRefusedMail } from "./application/services/order-change-refused-mail.service.js";
import { CustomerRequestMail } from "./application/services/customer-request-mail.service.js";
import { RingCustomerRequestReceived } from "./application/handlers/ring-customer-request-received.handler.js";
import { RingCustomerEmailReplyReceived } from "./application/handlers/ring-customer-email-reply-received.handler.js";
import { ReceiveEmailReplyHandler } from "./application/commands/receive-email-reply.handler.js";
import { EmailSenderAccountReader } from "./domain/ports/email-sender-account.reader.js";
import { PresumedOrderReader } from "./domain/ports/presumed-order.reader.js";
import { RecentEmailRepliesReader } from "./domain/ports/recent-email-replies.reader.js";
import { ContactInboundMailSink } from "./infrastructure/contact-inbound-mail.sink.js";
import { MemberEmailSenderAccountReader } from "./infrastructure/member-email-sender-account.reader.js";
import { OrderPresumedOrderReader } from "./infrastructure/order-presumed-order.reader.js";
import { PrismaRecentEmailRepliesReader } from "./infrastructure/prisma-recent-email-replies.reader.js";
import { GetContactSettingsHandler } from "./application/queries/get-contact-settings.handler.js";
import { GetCustomerRequestPhotoHandler } from "./application/queries/get-customer-request-photo.handler.js";
import { GetMyShopContactSettingsHandler } from "./application/queries/get-my-shop-contact-settings.handler.js";
import { GetShopContactSettingsHandler } from "./application/queries/get-shop-contact-settings.handler.js";
import { ListContactPhonesHandler } from "./application/queries/list-contact-phones.handler.js";
import { ListCustomerRequestsHandler } from "./application/queries/list-customer-requests.handler.js";
import { ListOfferedRequestReasonsHandler } from "./application/queries/list-offered-request-reasons.handler.js";
import { ListRequestReasonsHandler } from "./application/queries/list-request-reasons.handler.js";
import { ContactPhoneReader } from "./domain/ports/contact-phone.reader.js";
import { ContactPhoneRepository } from "./domain/ports/contact-phone.repository.js";
import { ContactSenderAudience } from "./domain/ports/contact-sender-audience.js";
import { ContactSettingsReader } from "./domain/ports/contact-settings.reader.js";
import { ContactSettingsRepository } from "./domain/ports/contact-settings.repository.js";
import { CustomerRequestReader } from "./domain/ports/customer-request.reader.js";
import { CustomerRequestRepository } from "./domain/ports/customer-request.repository.js";
import { CustomerRequestRetention } from "./domain/ports/customer-request.retention.js";
import { ReportableOrderReader } from "./domain/ports/reportable-order.reader.js";
import { RequestAuthorDirectory } from "./domain/ports/request-author.directory.js";
import { RequestPhotoStore } from "./domain/ports/request-photo.store.js";
import { RequestReasonReader } from "./domain/ports/request-reason.reader.js";
import { RequestReasonRepository } from "./domain/ports/request-reason.repository.js";
import { AdminContactPhonesController } from "./http/admin-contact-phones.controller.js";
import { AdminContactSettingsController } from "./http/admin-contact-settings.controller.js";
import { AdminCustomerRequestsController } from "./http/admin-customer-requests.controller.js";
import { AdminRequestReasonsController } from "./http/admin-request-reasons.controller.js";
import { ContactAnonymizationSweepController } from "./http/contact-anonymization-sweep.controller.js";
import { ContactMessagesController } from "./http/contact-messages.controller.js";
import { ContactController } from "./http/contact.controller.js";
import { MyContactMessagesController } from "./http/my-contact-messages.controller.js";
import { MyContactSettingsController } from "./http/my-contact-settings.controller.js";
import { MyOrderProblemsController } from "./http/my-order-problems.controller.js";
import { DocumentRequestPhotoStore } from "./infrastructure/document-request-photo.store.js";
import { OrderReportableOrderReader } from "./infrastructure/order-reportable-order.reader.js";
import {
  PrismaContactPhoneReader,
  PrismaContactPhoneRepository,
} from "./infrastructure/prisma-contact-phones.js";
import { PrismaContactSenderAudience } from "./infrastructure/prisma-contact-sender-audience.js";
import {
  PrismaContactSettingsReader,
  PrismaContactSettingsRepository,
} from "./infrastructure/prisma-contact-settings.js";
import { PrismaCustomerRequestReader } from "./infrastructure/prisma-customer-request.reader.js";
import { PrismaCustomerRequestRepository } from "./infrastructure/prisma-customer-request.repository.js";
import { PrismaCustomerRequestRetention } from "./infrastructure/prisma-customer-request.retention.js";
import { PrismaRequestAuthorDirectory } from "./infrastructure/prisma-request-author.directory.js";
import {
  PrismaRequestReasonReader,
  PrismaRequestReasonRepository,
} from "./infrastructure/prisma-request-reasons.js";
import { CompanySnapshotModule } from "../shared/company-snapshot/company-snapshot.module.js";

/**
 * **Les demandes clients** — motifs par formulaire, demandes (« Nous écrire »,
 * « Signaler un problème », « Demander une modification ») et leurs photos, la carte de contact et ses
 * numéros (`documentation/demandes-client/demandes-clients.md`).
 *
 * Importe `AccountModule` pour le `StaffDirectory` (l'auteur figé d'un geste),
 * et `OrdersModule` pour LIRE la commande signalée par ses ports et sa règle
 * d'accès. Le mailer et la cloche viennent de modules globaux. N'exporte que
 * `ContactInboundMailSink`, l'implémentation du port de la plateforme pour un
 * e-mail reçu, que `appBootstrap` relie : aucun autre contexte ne lit ni
 * n'écrit ces tables.
 */
@Module({
  imports: [CompanySnapshotModule, AccountModule, OrdersModule],
  controllers: [
    AdminRequestReasonsController,
    AdminCustomerRequestsController,
    AdminContactSettingsController,
    AdminContactPhonesController,
    ContactController,
    ContactMessagesController,
    MyContactMessagesController,
    MyContactSettingsController,
    MyOrderProblemsController,
    MyOrderChangeRequestsController,
    AdminOrderChangeRequestsController,
    ContactAnonymizationSweepController,
  ],
  providers: [
    { provide: RequestReasonRepository, useClass: PrismaRequestReasonRepository },
    { provide: RequestReasonReader, useClass: PrismaRequestReasonReader },
    { provide: CustomerRequestRepository, useClass: PrismaCustomerRequestRepository },
    { provide: CustomerRequestReader, useClass: PrismaCustomerRequestReader },
    { provide: CustomerRequestRetention, useClass: PrismaCustomerRequestRetention },
    { provide: RequestPhotoStore, useClass: DocumentRequestPhotoStore },
    { provide: ReportableOrderReader, useClass: OrderReportableOrderReader },
    { provide: RequestAuthorDirectory, useClass: PrismaRequestAuthorDirectory },
    { provide: ContactSettingsReader, useClass: PrismaContactSettingsReader },
    { provide: ContactSettingsRepository, useClass: PrismaContactSettingsRepository },
    { provide: ContactSenderAudience, useClass: PrismaContactSenderAudience },
    { provide: ContactPhoneRepository, useClass: PrismaContactPhoneRepository },
    { provide: ContactPhoneReader, useClass: PrismaContactPhoneReader },
    // La demande de modification (M4) : la commande et sa révision, par les
    // règles et le bus des commandes.
    { provide: ChangeableOrderReader, useClass: OrderChangeableOrderReader },
    { provide: OrderChangeRequestReader, useClass: PrismaOrderChangeRequestReader },
    { provide: OrderChangeApplier, useClass: BusOrderChangeApplier },
    { provide: OrderChangeQuoter, useClass: BusOrderChangeQuoter },
    RequestOrderChangeHandler,
    ApplyOrderChangeHandler,
    RefuseOrderChangeHandler,
    GetMyOrderChangeRequestHandler,
    QuoteOrderChangeHandler,
    CreateRequestReasonHandler,
    ReviseRequestReasonHandler,
    ArchiveRequestReasonHandler,
    ListRequestReasonsHandler,
    ListOfferedRequestReasonsHandler,
    SendContactMessageHandler,
    ReportOrderProblemHandler,
    MarkCustomerRequestHandledHandler,
    AnonymizeCustomerRequestsHandler,
    ListCustomerRequestsHandler,
    GetCustomerRequestPhotoHandler,
    CreateContactPhoneHandler,
    ReviseContactPhoneHandler,
    ArchiveContactPhoneHandler,
    ListContactPhonesHandler,
    UpdateContactSettingsHandler,
    GetContactSettingsHandler,
    GetShopContactSettingsHandler,
    GetMyShopContactSettingsHandler,
    CustomerRequestMail,
    OrderChangeAppliedMail,
    OrderChangeRefusedMail,
    RingCustomerRequestReceived,
    // Les réponses par e-mail (plan `plan-reponses-par-e-mail.md`, R2).
    { provide: RecentEmailRepliesReader, useClass: PrismaRecentEmailRepliesReader },
    { provide: EmailSenderAccountReader, useClass: MemberEmailSenderAccountReader },
    { provide: PresumedOrderReader, useClass: OrderPresumedOrderReader },
    ReceiveEmailReplyHandler,
    RingCustomerEmailReplyReceived,
    ContactInboundMailSink,
  ],
  exports: [ContactInboundMailSink],
})
export class ContactModule {}
