import { Module } from "@nestjs/common";

import { PickupAddressesModule } from "../pickup-addresses/pickup-addresses.module.js";

import { AddDeliveryStepHandler } from "./application/commands/add-delivery-step.handler.js";
import { AddDeliveryStepByStaffHandler } from "./application/commands/add-delivery-step-by-staff.handler.js";
import { RemoveDeliveryStepHandler } from "./application/commands/remove-delivery-step.handler.js";
import { RemoveDeliveryStepByStaffHandler } from "./application/commands/remove-delivery-step-by-staff.handler.js";
import { ReorderDeliveryStepsHandler } from "./application/commands/reorder-delivery-steps.handler.js";
import { ReorderDeliveryStepsByStaffHandler } from "./application/commands/reorder-delivery-steps-by-staff.handler.js";
import { ReviseDeliveryStepHandler } from "./application/commands/revise-delivery-step.handler.js";
import { ReviseDeliveryStepByStaffHandler } from "./application/commands/revise-delivery-step-by-staff.handler.js";
import { GetDeliveryProcedureHandler } from "./application/queries/get-delivery-procedure.handler.js";
import { GetDeliveryProcedureForStaffHandler } from "./application/queries/get-delivery-procedure-for-staff.handler.js";
import { GetDeliveryStepPhotoHandler } from "./application/queries/get-delivery-step-photo.handler.js";
import { GetDeliveryStepPhotoForStaffHandler } from "./application/queries/get-delivery-step-photo-for-staff.handler.js";
import { DeliveryProcedureLock } from "./domain/ports/delivery-procedure.lock.js";
import { DeliveryProcedureReader } from "./domain/ports/delivery-procedure.reader.js";
import { PrismaDeliveryProcedureLock } from "./infrastructure/prisma-delivery-procedure.lock.js";
import { DeliveryProcedureRepository } from "./domain/ports/delivery-procedure.repository.js";
import { DeliveryStepPhotoLocator } from "./domain/ports/delivery-step-photo.locator.js";
import { PrismaDeliveryProcedureReader } from "./infrastructure/prisma-delivery-procedure.reader.js";
import { PrismaDeliveryProcedureRepository } from "./infrastructure/prisma-delivery-procedure.repository.js";
import { PrismaDeliveryStepPhotoLocator } from "./infrastructure/prisma-delivery-step-photo.locator.js";
import { AdminCompanyDeliveryProcedureController } from "./http/admin-company-delivery-procedure.controller.js";
import { CompanyDeliveryProcedureController } from "./http/company-delivery-procedure.controller.js";

import { ActivateCompanyByStaffHandler } from "./application/commands/activate-company.handler.js";
import { AddCompanyContactHandler } from "./application/commands/add-company-contact.handler.js";
import { AddDeliveryAddressByStaffHandler } from "./application/commands/add-delivery-address-by-staff.handler.js";
import { SaveBillingAddressByStaffHandler } from "./application/commands/save-billing-address-by-staff.handler.js";
import { PreferFulfillmentByStaffHandler } from "./application/commands/prefer-fulfillment-by-staff.handler.js";
import { RemoveDeliveryAddressByStaffHandler } from "./application/commands/remove-delivery-address-by-staff.handler.js";
import { SetDefaultDeliveryByStaffHandler } from "./application/commands/set-default-delivery-by-staff.handler.js";
import { UpdateDeliveryAddressByStaffHandler } from "./application/commands/update-delivery-address-by-staff.handler.js";
import { SetDeliveryCrateByStaffHandler } from "./application/commands/set-delivery-crate-by-staff.handler.js";
import { GetDeliveryCrateForStaffHandler } from "./application/queries/get-delivery-crate-for-staff.handler.js";
import { SetDeliveryDoorstepRuleByStaffHandler } from "./application/commands/set-delivery-doorstep-rule-by-staff.handler.js";
import { GetDeliveryDoorstepRuleForStaffHandler } from "./application/queries/get-delivery-doorstep-rule-for-staff.handler.js";
import { GrantTermsHandler } from "./application/commands/grant-terms.handler.js";
import { BlockDirectDebitHandler } from "./application/commands/block-direct-debit.handler.js";
import { UnblockDirectDebitHandler } from "./application/commands/unblock-direct-debit.handler.js";
import { UpdateIdentityByStaffHandler } from "./application/commands/update-identity-by-staff.handler.js";
import { UploadKbisByStaffHandler } from "./application/commands/upload-kbis-by-staff.handler.js";
import { PreferFulfillmentHandler } from "./application/commands/prefer-fulfillment.handler.js";
import { AddDeliveryAddressHandler } from "./application/commands/add-delivery-address.handler.js";
import { AttachAccountHolderHandler } from "./application/commands/attach-account-holder.handler.js";
import { ChangeHolderEmailHandler } from "./application/commands/change-holder-email.handler.js";
import { CompanyOwnershipTransfer } from "./domain/ports/company-ownership-transfer.js";
import { PrismaCompanyOwnershipTransfer } from "./infrastructure/prisma-company-ownership-transfer.js";
import { CreateCompanyByStaffHandler } from "./application/commands/create-company-by-staff.handler.js";
import { CreateCompanyHandler } from "./application/commands/create-company.handler.js";
import { RemoveCompanyContactHandler } from "./application/commands/remove-company-contact.handler.js";
import { RemoveDeliveryAddressHandler } from "./application/commands/remove-delivery-address.handler.js";
import { HandleSupportRequestHandler } from "./application/commands/handle-support-request.handler.js";
import { RequestActivationSupportHandler } from "./application/commands/request-activation-support.handler.js";
import { ListSupportRequestsHandler } from "./application/queries/list-support-requests.handler.js";
import { SaveBillingAddressHandler } from "./application/commands/save-billing-address.handler.js";
import { SetDefaultDeliveryAddressHandler } from "./application/commands/set-default-delivery-address.handler.js";
import { UpdateCompanyContactHandler } from "./application/commands/update-company-contact.handler.js";
import { UpdateCompanyIdentityHandler } from "./application/commands/update-company-identity.handler.js";
import { UpdateDeliveryAddressHandler } from "./application/commands/update-delivery-address.handler.js";
import { RequestPaymentTermHandler } from "./application/commands/request-payment-term.handler.js";
import { UpdateMyProfileHandler } from "./application/commands/update-my-profile.handler.js";
import { AccountMarketingConsent } from "./application/services/account-marketing-consent.js";
import { LinkLoginMethodHandler } from "./application/commands/link-login-method.handler.js";
import { RequestPasswordResetHandler } from "./application/commands/request-password-reset.handler.js";
import { RevokeLoginMethodHandler } from "./application/commands/revoke-login-method.handler.js";
import { ListMyLoginMethodsHandler } from "./application/queries/list-my-login-methods.handler.js";
import { SendLoginMethodLinkedMail } from "./application/handlers/send-login-method-linked-mail.handler.js";
import { IdentityProofVerifier } from "./domain/ports/identity-proof.verifier.js";
import { LoginSubjectReader } from "./domain/ports/login-subject.reader.js";
import { Auth0IdentityProofVerifier } from "./infrastructure/auth0-identity-proof.verifier.js";
import { PrismaLoginSubjectReader } from "./infrastructure/prisma-login-subject.reader.js";
import { UpdateNavPreferencesHandler } from "./application/commands/update-nav-preferences.handler.js";
import { UpdatePrimaryContactHandler } from "./application/commands/update-primary-contact.handler.js";
import { UploadKbisHandler } from "./application/commands/upload-kbis.handler.js";
import { DownloadKbisForStaffHandler } from "./application/queries/download-kbis-for-staff.handler.js";
import { DownloadKbisHandler } from "./application/queries/download-kbis.handler.js";
import { GetMyAccountHandler } from "./application/queries/get-my-account.handler.js";
import { GetCompanyForStaffHandler } from "./application/queries/get-company-for-staff.handler.js";
import { ExportCustomersCsvHandler } from "./application/queries/export-customers-csv.handler.js";
import { GetCustomerPortfolioHandler } from "./application/queries/get-customer-portfolio.handler.js";
import { ListAllCompaniesHandler } from "./application/queries/list-all-companies.handler.js";
import { CountCompanyWarningsHandler } from "./application/queries/count-company-warnings.handler.js";
import { CompanyWarningsCounter } from "./domain/ports/company-warnings.counter.js";
import { PrismaCompanyWarningsCounter } from "./infrastructure/prisma-company-warnings.counter.js";
import { ListDirectDebitBlocksHandler } from "./application/queries/list-direct-debit-blocks.handler.js";
import { DirectDebitBlockReader } from "./domain/ports/direct-debit-block.reader.js";
import { PrismaDirectDebitBlockReader } from "./infrastructure/prisma-direct-debit-block.reader.js";
import { AdminDirectDebitBlocksController } from "./http/admin-direct-debit-blocks.controller.js";
import { ListCounterCustomersHandler } from "./application/queries/list-counter-customers.handler.js";
import { GetCounterCustomerHandler } from "./application/queries/get-counter-customer.handler.js";
import { CounterCustomerReader } from "./domain/ports/counter-customer.reader.js";
import { AccountEventCustomers } from "./infrastructure/account-event-customers.js";
import { PrismaCounterCustomerReader } from "./infrastructure/prisma-counter-customer.reader.js";
import { AdminCounterCustomersController } from "./http/admin-counter-customers.controller.js";
import { AdminCounterParticularsController } from "./http/admin-counter-particulars.controller.js";
import { AdminCounterAccountsController } from "./http/admin-counter-accounts.controller.js";
import { AdminCounterOpeningsController } from "./http/admin-counter-openings.controller.js";
import { AdminCounterOpeningSettingsController } from "./http/admin-counter-opening-settings.controller.js";
import { SetCounterOpeningSettingsHandler } from "./application/commands/set-counter-opening-settings.handler.js";
import { GetCounterOpeningSettingsHandler } from "./application/queries/get-counter-opening-settings.handler.js";
import { GetCounterOpeningsHandler } from "./application/queries/get-counter-openings.handler.js";
import { CounterOpeningSettingsReader } from "./domain/ports/counter-opening-settings.reader.js";
import { CounterOpeningSettingsRepository } from "./domain/ports/counter-opening-settings.repository.js";
import {
  PrismaCounterOpeningSettingsReader,
  PrismaCounterOpeningSettingsRepository,
} from "./infrastructure/prisma-counter-opening-settings.js";
import { OpenCounterAccountHandler } from "./application/commands/open-counter-account.handler.js";
import { CounterOpeningAttestations } from "./domain/ports/counter-opening-attestations.js";
import { PrismaCounterOpeningAttestations } from "./infrastructure/prisma-counter-opening-attestations.js";
import { AdminCounterOpenedAccountsController } from "./http/admin-counter-opened-accounts.controller.js";
import { ListCounterOpenedAccountsHandler } from "./application/queries/list-counter-opened-accounts.handler.js";
import { ConvertCounterAccountHandler } from "./application/commands/convert-counter-account.handler.js";
import { CounterOpenedAccountsReader } from "./domain/ports/counter-opened-accounts.reader.js";
import { PrismaCounterOpenedAccountsReader } from "./infrastructure/prisma-counter-opened-accounts.reader.js";
import { SearchClientsHandler } from "./application/queries/search-clients.handler.js";
import { ClientFinder } from "./domain/ports/client-finder.js";
import { PrismaClientFinder } from "./infrastructure/prisma-client.finder.js";
import { SearchCounterParticularsHandler } from "./application/queries/search-counter-particulars.handler.js";
import { RegisterCounterParticularHandler } from "./application/commands/register-counter-particular.handler.js";
import { AddCounterParticularEmailHandler } from "./application/commands/add-counter-particular-email.handler.js";
import { CounterParticularFileRepository } from "./domain/ports/counter-particular-file.repository.js";
import { EmailAddressHolders } from "./domain/ports/email-address-holders.js";
import { PrismaCounterParticularFileRepository } from "./infrastructure/prisma-counter-particular-file.repository.js";
import { PrismaEmailAddressHolders } from "./infrastructure/prisma-email-address-holders.js";
import { ParticularFinder } from "./domain/ports/particular-finder.js";
import { ParticularRegistry } from "./domain/ports/particular-registry.js";
import { PrismaParticularFinder } from "./infrastructure/prisma-particular.finder.js";
import { PrismaParticularRegistry } from "./infrastructure/prisma-particular.registry.js";
import { ParticularRecordsReader } from "./domain/ports/particular-records.reader.js";
import { ParticularStandingReader } from "./domain/ports/particular-standing.reader.js";
import { ParticularLoginReader } from "./domain/ports/particular-login.reader.js";
import { PrismaParticularRecordsReader } from "./infrastructure/prisma-particular-records.reader.js";
import { PrismaParticularStandingReader } from "./infrastructure/prisma-particular-standing.reader.js";
import { PrismaParticularLoginReader } from "./infrastructure/prisma-particular-login.reader.js";
import { ListCompanyAddressesHandler } from "./application/queries/list-company-addresses.handler.js";
import { GetMyCompanyActivationHandler } from "./application/queries/get-my-company-activation.handler.js";
import { AccountReader } from "./domain/ports/account.reader.js";
import { AdminCompanyReader } from "./domain/ports/admin-company.reader.js";
import { PendingAccessReader } from "./domain/ports/pending-access.reader.js";
import { CustomerAccessOverviewReader } from "./domain/ports/customer-access-overview.reader.js";
import { CompanyAddressReader } from "./domain/ports/company-address.reader.js";
import { DeliveryCrateReader } from "./domain/ports/delivery-crate.reader.js";
import { DeliveryDoorstepRuleReader } from "./domain/ports/delivery-doorstep-rule.reader.js";
import { CompanyAddressRepository } from "./domain/ports/company-address.repository.js";
import { CompanyContactRepository } from "./domain/ports/company-contact.repository.js";
import { CompanyRepository } from "./domain/ports/company.repository.js";
import { CustomerIdentityPort } from "./domain/ports/customer-identity.port.js";
import {
  CompanyMemberReader,
  CompanyMemberRepository,
} from "./domain/ports/company-member.repository.js";
import { AccountAccessOpener } from "./application/services/account-access-opener.js";
import { FormerHolderNotice } from "./application/services/former-holder-notice.js";
import { UserMailboxReader } from "./domain/ports/user-mailbox.reader.js";
import { HolderAccountEmailReader } from "./domain/ports/holder-account-email.reader.js";
import { PrismaHolderAccountEmailReader } from "./infrastructure/prisma-holder-account-email.reader.js";
import {
  AccountAccessGranter,
  GrantAccountAccess,
} from "./application/services/grant-account-access.service.js";
import { CompanyOpeningReplay } from "./application/services/company-opening-replay.js";
import { AccountJournalNames } from "./application/services/account-journal-names.service.js";
import { CommerceDeliveryAddressPointCorrector } from "./application/services/commerce-delivery-address-point-corrector.js";
import { CompanyContactBook } from "./application/services/company-contact-book.service.js";
import { ListCompanyMembersHandler } from "./application/queries/list-company-members.handler.js";
import { InviteCompanyMemberHandler } from "./application/commands/invite-company-member.handler.js";
import { AddContactByStaffHandler } from "./application/commands/add-contact-by-staff.handler.js";
import { RemoveContactByStaffHandler } from "./application/commands/remove-contact-by-staff.handler.js";
import { UpdateContactByStaffHandler } from "./application/commands/update-contact-by-staff.handler.js";
import { UpdatePrimaryContactByStaffHandler } from "./application/commands/update-primary-contact-by-staff.handler.js";
import { EstablishmentDirectory } from "./domain/ports/establishment-directory.js";
import { OnCompanyDeclaredResolveNaf } from "./application/handlers/on-company-declared-resolve-naf.handler.js";
import { RechercheEntreprisesEstablishmentDirectory } from "./infrastructure/recherche-entreprises-establishment.directory.js";
import { MembershipReader } from "./domain/ports/membership.reader.js";
import { SiteHeirsReader } from "./domain/ports/site-heirs.reader.js";
import { CompanyNameReader } from "./domain/ports/company-name.reader.js";
import { NotedContactReader } from "./domain/ports/noted-contact.reader.js";
import { PrismaNotedContactReader } from "./infrastructure/prisma-noted-contact.reader.js";
import { CompanySalesIdentityReader } from "./domain/ports/company-sales-identity.reader.js";
import { PrismaCompanySalesIdentityReader } from "./infrastructure/prisma-company-sales-identity.reader.js";
import { PrismaCompanyNameReader } from "./infrastructure/prisma-company-name.reader.js";
import { NavPreferencesRepository } from "./domain/ports/nav-preferences.repository.js";
import { UserProfileRepository } from "./domain/ports/user-profile.repository.js";
import { AppConfig } from "../../platform/config/app-config.js";
import { Auth0CustomerIdentity } from "./infrastructure/auth0-customer-identity.js";
import { DevCustomerIdentity } from "./infrastructure/dev-customer-identity.js";
import { SubjectRoutedCustomerIdentity } from "./infrastructure/subject-routed-customer-identity.js";
import {
  PrismaCompanyMemberReader,
  PrismaCompanyMemberRepository,
} from "./infrastructure/prisma-company-member.repository.js";
import { PrismaAccountReader } from "./infrastructure/prisma-account.reader.js";
import { PrismaAdminCompanyReader } from "./infrastructure/prisma-admin-company.reader.js";
import { PrismaPendingAccessReader } from "./infrastructure/prisma-pending-access.reader.js";
import { PrismaCustomerAccessOverviewReader } from "./infrastructure/prisma-customer-access-overview.reader.js";
import { ListPendingAccessHandler } from "./application/queries/list-pending-access.handler.js";
import { ListCustomerAccessHandler } from "./application/queries/list-customer-access.handler.js";
import { IssuePasswordLinkHandler } from "./application/commands/issue-password-link.handler.js";
import { PrismaCompanyAddressReader } from "./infrastructure/prisma-company-address.reader.js";
import { PrismaDeliveryCrateReader } from "./infrastructure/prisma-delivery-crate.reader.js";
import { PrismaDeliveryDoorstepRuleReader } from "./infrastructure/prisma-delivery-doorstep-rule.reader.js";
import { PrismaCompanyAddressRepository } from "./infrastructure/prisma-company-address.repository.js";
import { PrismaCompanyContactRepository } from "./infrastructure/prisma-company-contact.repository.js";
import { PrismaCompanyRepository } from "./infrastructure/prisma-company.repository.js";
import { CompanyNafSweepController } from "./http/company-naf-sweep.controller.js";
import { SweepMissingNafHandler } from "./application/commands/sweep-missing-naf.handler.js";
import { CompaniesWithoutNafReader } from "./domain/ports/companies-without-naf.reader.js";
import { PrismaCompaniesWithoutNafReader } from "./infrastructure/prisma-companies-without-naf.reader.js";
import { CompanyNafWriter } from "./domain/ports/company-naf.writer.js";
import { PrismaCompanyNafWriter } from "./infrastructure/prisma-company-naf.writer.js";
import { StaffBlockDirectory } from "./infrastructure/staff-block-directory.js";
import { StaffDirectory } from "./domain/ports/staff-directory.js";
import { CertifyKbisHandler } from "./application/commands/certify-kbis.handler.js";
import { NoteCompanyContactHandler } from "./application/commands/note-company-contact.handler.js";
import { WithdrawCompanyContactHandler } from "./application/commands/withdraw-company-contact.handler.js";
import { AssignCompanyFollowerHandler } from "./application/commands/assign-company-follower.handler.js";
import { RevokeKbisCertificationHandler } from "./application/commands/revoke-kbis-certification.handler.js";
import { PrismaMembershipReader } from "./infrastructure/prisma-membership.reader.js";
import { PrismaSiteHeirsReader } from "./infrastructure/prisma-site-heirs.reader.js";
import { PrismaNavPreferencesRepository } from "./infrastructure/prisma-nav-preferences.repository.js";
import { PrismaUserProfileRepository } from "./infrastructure/prisma-user-profile.repository.js";
import { PrismaSupportRequestRepository } from "./infrastructure/prisma-support-request.repository.js";
import { SupportRequestRepository } from "./domain/ports/support-request.repository.js";
import { SupportRequestReader } from "./domain/ports/support-request.reader.js";
import { PrismaSupportRequestReader } from "./infrastructure/prisma-support-request.reader.js";
import { SupportRequestedMail } from "./application/services/support-requested-mail.service.js";
import { AdminCompaniesController } from "./http/admin-companies.controller.js";
import { AdminCompanyHierarchyController } from "./http/admin-company-hierarchy.controller.js";
import { AdminCompanyPricingFollowController } from "./http/admin-company-pricing-follow.controller.js";
import { CreateSubAccountHandler } from "./application/commands/create-sub-account.handler.js";
import { AttachToParentHandler } from "./application/commands/attach-to-parent.handler.js";
import { DetachFromParentHandler } from "./application/commands/detach-from-parent.handler.js";
import { FollowParentHandler } from "./application/commands/follow-parent.handler.js";
import { StopFollowingParentHandler } from "./application/commands/stop-following-parent.handler.js";
import { SetCollectionFormHandler } from "./application/commands/set-collection-form.handler.js";
import { CollectionFormRepository } from "./domain/ports/collection-form.repository.js";
import { PrismaCollectionFormRepository } from "./infrastructure/prisma-collection-form.repository.js";
import { SetGroupWithoutDeliveryHandler } from "./application/commands/set-group-without-delivery.handler.js";
import { AccountHierarchyLock } from "./domain/ports/account-hierarchy.lock.js";
import { CompanyFollowsReader } from "./domain/ports/company-follows.reader.js";
import { CompanyFollowsRepository } from "./domain/ports/company-follows.repository.js";
import { PrismaAccountHierarchyLock } from "./infrastructure/prisma-account-hierarchy.lock.js";
import { PrismaCompanyFollowsReader } from "./infrastructure/prisma-company-follows.reader.js";
import { CompanyReachability } from "./domain/ports/company-reachability.js";
import { PendingCarriedSitesReader } from "./domain/ports/pending-carried-sites.reader.js";
import { PrismaCompanyReachability } from "./infrastructure/prisma-company-reachability.js";
import { PrismaPendingCarriedSitesReader } from "./infrastructure/prisma-pending-carried-sites.reader.js";
import { CarriedSiteActivation } from "./application/services/carried-site-activation.js";
import { CarriedSitesCascade } from "./application/services/carried-sites-cascade.js";
import { BillingNatureNeighboursReader } from "./domain/ports/billing-nature-neighbours.reader.js";
import { PrismaBillingNatureNeighboursReader } from "./infrastructure/prisma-billing-nature-neighbours.reader.js";
import { InHouseBillingNeighboursReader } from "./domain/ports/in-house-billing-neighbours.reader.js";
import { InHouseDeclarationReader } from "./domain/ports/in-house-declaration.reader.js";
import { InHousePayerReader } from "./domain/ports/in-house-payer.reader.js";
import { InHousePayersReader } from "./domain/ports/in-house-payers.reader.js";
import { InHouseMonthPayersReader } from "./domain/ports/in-house-month-payers.reader.js";
import { InHousePeriodsReader } from "./domain/ports/in-house-periods.reader.js";
import {
  PrismaInHouseMonthPayersReader,
  PrismaInHousePeriodsReader,
} from "./infrastructure/prisma-in-house-periods.reader.js";
import { InHousePayerRepository } from "./domain/ports/in-house-payer.repository.js";
import { PrismaInHouseBillingNeighboursReader } from "./infrastructure/prisma-in-house-billing-neighbours.reader.js";
import { PrismaInHouseDeclarationReader } from "./infrastructure/prisma-in-house-declaration.reader.js";
import {
  PrismaInHousePayerReader,
  PrismaInHousePayersReader,
} from "./infrastructure/prisma-in-house-payer.reader.js";
import { PrismaInHousePayerRepository } from "./infrastructure/prisma-in-house-payer.repository.js";
import { AdminCompanyInHouseController } from "./http/admin-company-in-house.controller.js";
import { GetInHousePayerHandler } from "./application/queries/get-in-house-payer.handler.js";
import { SetInHousePayerHandler } from "./application/commands/set-in-house-payer.handler.js";
import { PrismaCompanyFollowsRepository } from "./infrastructure/prisma-company-follows.repository.js";
import { AdminCompanyMembersController } from "./http/admin-company-members.controller.js";
import { AdminCompanyContactsController } from "./http/admin-company-contacts.controller.js";
import { AdminCompanyNotedContactsController } from "./http/admin-company-noted-contacts.controller.js";
import { AdminCompanyFollowerController } from "./http/admin-company-follower.controller.js";
import { AdminCompanyPiecesController } from "./http/admin-company-pieces.controller.js";
import { AdminCompanyDeletionController } from "./http/admin-company-deletion.controller.js";
import { AdminCompanyChorusRoutingController } from "./http/admin-company-chorus-routing.controller.js";
import { RecordChorusRoutingHandler } from "./application/commands/record-chorus-routing.handler.js";
import { ChorusRoutingRepository } from "./domain/ports/chorus-routing.repository.js";
import { PrismaChorusRoutingRepository } from "./infrastructure/prisma-chorus-routing.repository.js";
import {
  EXTERNAL_ORDER_NUMBER_CONTROLLERS,
  EXTERNAL_ORDER_NUMBER_PROVIDERS,
} from "./external-order-number.providers.js";
import {
  SEPARATE_INVOICE_CHOICE_CONTROLLERS,
  SEPARATE_INVOICE_CHOICE_PROVIDERS,
} from "./separate-invoice-choice.providers.js";
import { AdminCompanyChorusServiceController } from "./http/admin-company-chorus-service.controller.js";
import { RecordChorusServiceHandler } from "./application/commands/record-chorus-service.handler.js";
import { ChorusServiceRepository } from "./domain/ports/chorus-service.repository.js";
import { PrismaChorusServiceRepository } from "./infrastructure/prisma-chorus-service.repository.js";
import { CompaniesController } from "./http/companies.controller.js";
import { AdminAccessPendingController } from "./http/admin-access-pending.controller.js";
import { AdminCustomerAccessController } from "./http/admin-customer-access.controller.js";
import { AdminSupportController } from "./http/admin-support.controller.js";
import { SupportController } from "./http/support.controller.js";
import { ChangeCompanyStatusHandler } from "./application/commands/change-company-status.handler.js";
import { DeleteCompanyHandler } from "./application/commands/delete-company.handler.js";
import { RestoreCompanyHandler } from "./application/commands/restore-company.handler.js";
import { GetCustomerSheetHandler } from "./application/queries/get-customer-sheet.handler.js";
import { DeliveryTimingsReader } from "./domain/ports/delivery-timings.reader.js";
import { PrismaDeliveryTimingsReader } from "./infrastructure/prisma-delivery-timings.reader.js";
import { CustomerSheetReader } from "./domain/ports/customer-sheet.reader.js";
import { PrismaCustomerSheetReader } from "./infrastructure/prisma-customer-sheet.reader.js";
import { CompanyAddressesController } from "./http/company-addresses.controller.js";
import { CompanyContactsController } from "./http/company-contacts.controller.js";
import { CompanyKbisController } from "./http/company-kbis.controller.js";
import { MeController } from "./http/me.controller.js";
import { MeMarketingController } from "./http/me-marketing.controller.js";
import { AcceptMarketingPartnersHandler } from "./application/commands/accept-marketing-partners.handler.js";
import { SubscribeMyMarketingHandler } from "./application/commands/subscribe-my-marketing.handler.js";
import { UnsubscribeMyMarketingHandler } from "./application/commands/unsubscribe-my-marketing.handler.js";
import { GetMyMarketingPreferencesHandler } from "./application/queries/get-my-marketing-preferences.handler.js";
import { DeclareMyEstablishmentHandler } from "./application/commands/declare-my-establishment.handler.js";
import { PersonAttachmentLock } from "./domain/ports/person-attachment.lock.js";
import { PrismaPersonAttachmentLock } from "./infrastructure/prisma-person-attachment.lock.js";
import { ImpersonationSubjects } from "../../platform/auth/impersonation-subjects.resolver.js";
import { PrismaImpersonationSubjects } from "./infrastructure/prisma-impersonation-subjects.js";
import { PrincipalResolver } from "../../platform/auth/principal.resolver.js";
import { CustomerPrincipalResolver } from "./infrastructure/customer-principal.resolver.js";
import { CachedPrincipalResolver } from "./infrastructure/cached-principal.resolver.js";
import { TrackedPrincipalResolver } from "./infrastructure/tracked-principal.resolver.js";
import { PrincipalStampReader } from "./domain/ports/principal-stamp.reader.js";
import { PrismaPrincipalStampReader } from "./infrastructure/prisma-principal-stamp.reader.js";
import { UnknownSubjectAdmission } from "./infrastructure/unknown-subject-admission.js";
import { GuestAccountClaim } from "./infrastructure/guest-account-claim.js";
import { MembershipAcceptance } from "./infrastructure/membership-acceptance.js";
import { InvitationRenewal } from "./domain/ports/invitation-renewal.js";
import { PrismaInvitationRenewal } from "./infrastructure/prisma-invitation-renewal.js";
import { AcceptedMembersReader } from "./domain/ports/accepted-members.reader.js";
import { DeliveryPostalCodesReader } from "./domain/ports/delivery-postal-codes.reader.js";
import { CompanyParentReader } from "./domain/ports/company-parent.reader.js";
import { SitePrincipalLock } from "./domain/ports/site-principal.lock.js";
import { PrismaSitePrincipalLock } from "./infrastructure/prisma-site-principal.lock.js";
import { CompanyRowLock } from "./domain/ports/company-row.lock.js";
import { SiretHolderReader } from "./domain/ports/siret-holder.reader.js";
import { PrismaCompanyRowLock } from "./infrastructure/prisma-company-row.lock.js";
import { PrismaSiretHolderReader } from "./infrastructure/prisma-siret-holder.reader.js";
import { SiteGesturePublisher } from "./application/services/site-gesture.publisher.js";
import { SubAccountNoticeRulesReader } from "./domain/ports/sub-account-notice-rules.reader.js";
import { SubAccountNoticeRulesWriter } from "./domain/ports/sub-account-notice-rules.writer.js";
import {
  SubAccountNoticeSwitchReader,
  SubAccountNoticeSwitchWriter,
} from "./domain/ports/sub-account-notice-switch.js";
import {
  PrismaSubAccountNoticeSwitchReader,
  PrismaSubAccountNoticeSwitchWriter,
} from "./infrastructure/prisma-sub-account-notice-switch.store.js";
import { PrismaAcceptedMembersReader } from "./infrastructure/prisma-accepted-members.reader.js";
import { PrismaDeliveryPostalCodesReader } from "./infrastructure/prisma-delivery-postal-codes.reader.js";
import { PrismaCompanyParentReader } from "./infrastructure/prisma-company-parent.reader.js";
import { CompanyLifecycleReader } from "./domain/ports/company-lifecycle.reader.js";
import { CompaniesVersionSource } from "./application/services/companies-version.source.js";
import { PruneCompanyChangesHandler } from "./application/commands/prune-company-changes.handler.js";
import { CompanyChangeVersionReader } from "./domain/ports/company-change-version.reader.js";
import { CompanyChangePruner } from "./domain/ports/company-change.pruner.js";
import { PrismaCompanyChangeVersionReader } from "./infrastructure/prisma-company-change-version.reader.js";
import { PrismaCompanyChangePruner } from "./infrastructure/prisma-company-change.pruner.js";
import { PrismaCompanyLifecycleReader } from "./infrastructure/prisma-company-lifecycle.reader.js";
import {
  PrismaSubAccountNoticeRulesReader,
  PrismaSubAccountNoticeRulesWriter,
} from "./infrastructure/prisma-sub-account-notice-rules.store.js";
// La carte d'un sous-compte (`carte-des-sites.md`, C3).
import { CompanySubAccountMenuController } from "./http/company-sub-account-menu.controller.js";
import { AdminCompanySubAccountMenuController } from "./http/admin-company-sub-account-menu.controller.js";
import { SetSubAccountMenuHandler } from "./application/commands/set-sub-account-menu.handler.js";
import { SetSubAccountMenuByStaffHandler } from "./application/commands/set-sub-account-menu-by-staff.handler.js";
import { GetSubAccountMenuHandler } from "./application/queries/get-sub-account-menu.handler.js";
import { GetSubAccountMenuForStaffHandler } from "./application/queries/get-sub-account-menu-for-staff.handler.js";
import { SubAccountMenuWriting } from "./application/services/sub-account-menu-writing.js";
import { SubAccountMenuRepository } from "./domain/ports/sub-account-menu.repository.js";
import { SubAccountMenuReader } from "./domain/ports/sub-account-menu.reader.js";
import { SubAccountMenuAccessReader } from "./domain/ports/sub-account-menu-access.reader.js";
import { PrismaSubAccountMenuRepository } from "./infrastructure/prisma-sub-account-menu.repository.js";
import { PrismaSubAccountMenuReader } from "./infrastructure/prisma-sub-account-menu.reader.js";
import { PrismaSubAccountMenuAccessReader } from "./infrastructure/prisma-sub-account-menu-access.reader.js";
import { CompanySitesMenuController } from "./http/company-sites-menu.controller.js";
import { AdminCompanySitesMenuController } from "./http/admin-company-sites-menu.controller.js";
import { SetPrincipalSitesMenuHandler } from "./application/commands/set-principal-sites-menu.handler.js";
import { SetPrincipalSitesMenuByStaffHandler } from "./application/commands/set-principal-sites-menu-by-staff.handler.js";
import { SetSubAccountMenuStateHandler } from "./application/commands/set-sub-account-menu-state.handler.js";
import { SetSubAccountMenuStateByStaffHandler } from "./application/commands/set-sub-account-menu-state-by-staff.handler.js";
import { GetPrincipalSitesMenuHandler } from "./application/queries/get-principal-sites-menu.handler.js";
import { GetPrincipalSitesMenuForStaffHandler } from "./application/queries/get-principal-sites-menu-for-staff.handler.js";
import { PrincipalSitesMenuRepository } from "./domain/ports/principal-sites-menu.repository.js";
import { PrincipalSitesMenuReader } from "./domain/ports/principal-sites-menu.reader.js";
import { PrismaPrincipalSitesMenuRepository } from "./infrastructure/prisma-principal-sites-menu.repository.js";
import { PrismaPrincipalSitesMenuReader } from "./infrastructure/prisma-principal-sites-menu.reader.js";
import { CompanySnapshotModule } from "../shared/company-snapshot/company-snapshot.module.js";

/**
 * Contexte **compte** : la personne (son profil) et ses entreprises.
 *
 * Les ports sont câblés sur leurs adaptateurs ici, dans le seul fichier du
 * contexte qui connaisse les deux côtés. Les handlers, eux, ne voient que les
 * classes abstraites — c'est ce qui les rend testables avec de simples doubles,
 * sans Prisma ni réseau.
 */
@Module({
  // Le nom d'un point de retrait, que le journal des préférences fige
  // (`PickupPointNames`, §7 du plan des phrases, 2026-10-30).
  imports: [CompanySnapshotModule, PickupAddressesModule],
  controllers: [
    CompanyNafSweepController,
    MeController,
    MeMarketingController,
    CompaniesController,
    CompanyContactsController,
    CompanyKbisController,
    CompanyAddressesController,
    SupportController,
    AdminSupportController,
    AdminAccessPendingController,
    AdminCustomerAccessController,
    AdminCompaniesController,
    AdminDirectDebitBlocksController,
    AdminCounterCustomersController,
    AdminCounterParticularsController,
    AdminCounterAccountsController,
    AdminCounterOpeningsController,
    AdminCounterOpeningSettingsController,
    AdminCounterOpenedAccountsController,
    AdminCompanyMembersController,
    AdminCompanyContactsController,
    AdminCompanyNotedContactsController,
    AdminCompanyFollowerController,
    AdminCompanyPiecesController,
    AdminCompanyDeletionController,
    AdminCompanyChorusRoutingController,
    AdminCompanyChorusServiceController,
    CompanyDeliveryProcedureController,
    AdminCompanyDeliveryProcedureController,
    // Les sous-comptes (plan `sous-comptes.md`, S1) : la fiche, et le
    // suivi du tarif derrière le droit de tarification (Q9).
    AdminCompanyHierarchyController,
    AdminCompanyPricingFollowController,
    CompanySubAccountMenuController,
    AdminCompanySubAccountMenuController,
    AdminCompanyInHouseController,
    CompanySitesMenuController,
    AdminCompanySitesMenuController,
    ...EXTERNAL_ORDER_NUMBER_CONTROLLERS,
    ...SEPARATE_INVOICE_CHOICE_CONTROLLERS,
  ],
  providers: [
    ...EXTERNAL_ORDER_NUMBER_PROVIDERS,
    ...SEPARATE_INVOICE_CHOICE_PROVIDERS,
    CompaniesVersionSource,
    PruneCompanyChangesHandler,
    { provide: CompanyChangeVersionReader, useClass: PrismaCompanyChangeVersionReader },
    { provide: CompanyChangePruner, useClass: PrismaCompanyChangePruner },
    UpdateMyProfileHandler,
    // Le registre marketing après l'inscription et le changement d'adresse
    // (plan de désinscription, C2), par le canal du bloc `mail`.
    AccountMarketingConsent,
    // « Mes préférences » (C3).
    GetMyMarketingPreferencesHandler,
    SubscribeMyMarketingHandler,
    UnsubscribeMyMarketingHandler,
    AcceptMarketingPartnersHandler,
    // Les méthodes de connexion (`le-profil-et-l-ouverture-de-compte-pro.md`,
    // « Les méthodes de connexion ») : la liste et les deux gestes, plus l'alerte à l'adresse du compte.
    ListMyLoginMethodsHandler,
    LinkLoginMethodHandler,
    RevokeLoginMethodHandler,
    SendLoginMethodLinkedMail,
    // « Changer mon mot de passe », depuis son profil (plan
    // `le-profil-et-l-ouverture-de-compte-pro.md`, « Le lien de mot de passe ») : chemin NEUF, et pas le geste staff
    // rebranché — celui-ci rend le lien à son appelant, ce qui est exactement
    // ce qu'il ne faut pas ici.
    RequestPasswordResetHandler,
    // La preuve de possession d'un compte tiers : un port du contexte, servi
    // par le vérificateur d'id_token de `platform/auth/` — le handler ne sait
    // pas qu'il existe un JWKS.
    { provide: IdentityProofVerifier, useClass: Auth0IdentityProofVerifier },
    // « Ce sujet ouvre-t-il déjà un autre compte ? » — la lecture qui échappe
    // au fournisseur, et le seul garde-fou contre un compte orphelin.
    { provide: LoginSubjectReader, useClass: PrismaLoginSubjectReader },
    DeclareMyEstablishmentHandler,
    // Le verrou de la porte pro : il ne vit que sous l'unité de travail du handler.
    { provide: PersonAttachmentLock, useClass: PrismaPersonAttachmentLock },
    UpdateNavPreferencesHandler,
    CreateCompanyHandler,
    CreateCompanyByStaffHandler,
    AttachAccountHolderHandler,
    ChangeHolderEmailHandler,
    ListCompanyMembersHandler,
    InviteCompanyMemberHandler,
    UpdatePrimaryContactByStaffHandler,
    AddContactByStaffHandler,
    UpdateContactByStaffHandler,
    RemoveContactByStaffHandler,
    { provide: AccountAccessGranter, useClass: GrantAccountAccess },
    CompanyOpeningReplay,
    // La même instance, vue par le geste qui envoie après sa transaction (cas 9).
    { provide: AccountAccessOpener, useExisting: AccountAccessGranter },
    FormerHolderNotice,
    { provide: UserMailboxReader, useExisting: UserProfileRepository },
    { provide: HolderAccountEmailReader, useClass: PrismaHolderAccountEmailReader },
    { provide: CompanyOwnershipTransfer, useClass: PrismaCompanyOwnershipTransfer },
    // Le carnet d'interlocuteurs : ses deux règles (une adresse, un rôle) valent
    // pour les deux portes, elles ne vivent donc pas dans les handlers.
    CompanyContactBook,
    // Les noms qu'un fait fige au moment du geste (lot B du plan des phrases).
    AccountJournalNames,
    CommerceDeliveryAddressPointCorrector,
    { provide: CompanyMemberReader, useClass: PrismaCompanyMemberReader },
    { provide: SiteHeirsReader, useClass: PrismaSiteHeirsReader },
    { provide: CompanyMemberRepository, useClass: PrismaCompanyMemberRepository },
    GetMyAccountHandler,
    UpdatePrimaryContactHandler,
    AddCompanyContactHandler,
    UpdateCompanyContactHandler,
    RemoveCompanyContactHandler,
    UploadKbisHandler,
    DownloadKbisHandler,
    DownloadKbisForStaffHandler,
    SaveBillingAddressHandler,
    AddDeliveryAddressHandler,
    UpdateDeliveryAddressHandler,
    RemoveDeliveryAddressHandler,
    SetDefaultDeliveryAddressHandler,
    ListCompanyAddressesHandler,
    GetMyCompanyActivationHandler,
    GetCompanyForStaffHandler,
    UpdateCompanyIdentityHandler,
    RequestPaymentTermHandler,
    PreferFulfillmentHandler,
    ActivateCompanyByStaffHandler,
    // Les sous-comptes (S1) : six gestes sous UN verrou consultatif.
    CreateSubAccountHandler,
    AttachToParentHandler,
    DetachFromParentHandler,
    FollowParentHandler,
    StopFollowingParentHandler,
    SetCollectionFormHandler,
    SetGroupWithoutDeliveryHandler,
    { provide: AccountHierarchyLock, useClass: PrismaAccountHierarchyLock },
    { provide: CompanyFollowsReader, useClass: PrismaCompanyFollowsReader },
    { provide: CompanyReachability, useClass: PrismaCompanyReachability },
    { provide: PendingCarriedSitesReader, useClass: PrismaPendingCarriedSitesReader },
    CarriedSiteActivation,
    CarriedSitesCascade,
    { provide: BillingNatureNeighboursReader, useClass: PrismaBillingNatureNeighboursReader },
    // La nature « maison » (restaurants-maison.md) : un dépôt, et trois lectures étroites.
    { provide: InHousePayerRepository, useClass: PrismaInHousePayerRepository },
    { provide: InHousePayerReader, useClass: PrismaInHousePayerReader },
    { provide: InHousePayersReader, useClass: PrismaInHousePayersReader },
    { provide: InHouseMonthPayersReader, useClass: PrismaInHouseMonthPayersReader },
    { provide: InHousePeriodsReader, useClass: PrismaInHousePeriodsReader },
    { provide: InHouseDeclarationReader, useClass: PrismaInHouseDeclarationReader },
    { provide: InHouseBillingNeighboursReader, useClass: PrismaInHouseBillingNeighboursReader },
    { provide: CompanyFollowsRepository, useClass: PrismaCompanyFollowsRepository },
    { provide: CollectionFormRepository, useClass: PrismaCollectionFormRepository },
    ChangeCompanyStatusHandler,
    DeleteCompanyHandler,
    RestoreCompanyHandler,
    GetCustomerSheetHandler,
    UploadKbisByStaffHandler,
    CertifyKbisHandler,
    RecordChorusRoutingHandler,
    RecordChorusServiceHandler,
    NoteCompanyContactHandler,
    WithdrawCompanyContactHandler,
    { provide: NotedContactReader, useClass: PrismaNotedContactReader },
    AssignCompanyFollowerHandler,
    RevokeKbisCertificationHandler,
    UpdateIdentityByStaffHandler,
    GrantTermsHandler,
    BlockDirectDebitHandler,
    UnblockDirectDebitHandler,
    PreferFulfillmentByStaffHandler,
    SaveBillingAddressByStaffHandler,
    AddDeliveryAddressByStaffHandler,
    UpdateDeliveryAddressByStaffHandler,
    // La décision réglée d'avance à la porte, par adresse (B3 bis).
    SetDeliveryDoorstepRuleByStaffHandler,
    GetDeliveryDoorstepRuleForStaffHandler,
    { provide: DeliveryDoorstepRuleReader, useClass: PrismaDeliveryDoorstepRuleReader },
    SetDeliveryCrateByStaffHandler,
    GetDeliveryCrateForStaffHandler,
    { provide: DeliveryCrateReader, useClass: PrismaDeliveryCrateReader },
    SetDefaultDeliveryByStaffHandler,
    RemoveDeliveryAddressByStaffHandler,
    RequestActivationSupportHandler,
    HandleSupportRequestHandler,
    ListSupportRequestsHandler,
    ListAllCompaniesHandler,
    CountCompanyWarningsHandler,
    { provide: CompanyWarningsCounter, useClass: PrismaCompanyWarningsCounter },
    ListDirectDebitBlocksHandler,
    ListCounterCustomersHandler,
    SearchClientsHandler,
    SearchCounterParticularsHandler,
    RegisterCounterParticularHandler,
    AddCounterParticularEmailHandler,
    OpenCounterAccountHandler,
    SetCounterOpeningSettingsHandler,
    GetCounterOpeningSettingsHandler,
    GetCounterOpeningsHandler,
    { provide: CounterOpeningSettingsReader, useClass: PrismaCounterOpeningSettingsReader },
    { provide: CounterOpeningSettingsRepository, useClass: PrismaCounterOpeningSettingsRepository },
    ListCounterOpenedAccountsHandler,
    ConvertCounterAccountHandler,
    GetCounterCustomerHandler,
    GetCustomerPortfolioHandler,
    ExportCustomersCsvHandler,
    { provide: UserProfileRepository, useClass: PrismaUserProfileRepository },
    { provide: NavPreferencesRepository, useClass: PrismaNavPreferencesRepository },
    { provide: AdminCompanyReader, useClass: PrismaAdminCompanyReader },
    { provide: DirectDebitBlockReader, useClass: PrismaDirectDebitBlockReader },
    { provide: CounterCustomerReader, useClass: PrismaCounterCustomerReader },
    AccountEventCustomers,
    { provide: ClientFinder, useClass: PrismaClientFinder },
    { provide: ParticularFinder, useClass: PrismaParticularFinder },
    { provide: ParticularRegistry, useClass: PrismaParticularRegistry },
    { provide: CounterParticularFileRepository, useClass: PrismaCounterParticularFileRepository },
    { provide: EmailAddressHolders, useClass: PrismaEmailAddressHolders },
    // La fiche choisie est-elle un particulier ? Lu par la commande notée au comptoir.
    { provide: ParticularRecordsReader, useClass: PrismaParticularRecordsReader },
    { provide: ParticularStandingReader, useClass: PrismaParticularStandingReader },
    // La fiche a-t-elle un compte ? Lu par la saisie d'une fiche pour figer le public des promotions.
    { provide: ParticularLoginReader, useClass: PrismaParticularLoginReader },
    { provide: PendingAccessReader, useClass: PrismaPendingAccessReader },
    { provide: InvitationRenewal, useClass: PrismaInvitationRenewal },
    { provide: CounterOpeningAttestations, useClass: PrismaCounterOpeningAttestations },
    { provide: CounterOpenedAccountsReader, useClass: PrismaCounterOpenedAccountsReader },
    ListPendingAccessHandler,
    { provide: CustomerAccessOverviewReader, useClass: PrismaCustomerAccessOverviewReader },
    ListCustomerAccessHandler,
    IssuePasswordLinkHandler,
    { provide: DeliveryTimingsReader, useClass: PrismaDeliveryTimingsReader },
    { provide: CustomerSheetReader, useClass: PrismaCustomerSheetReader },
    { provide: CompanyRepository, useClass: PrismaCompanyRepository },
    { provide: ChorusRoutingRepository, useClass: PrismaChorusRoutingRepository },
    { provide: ChorusServiceRepository, useClass: PrismaChorusServiceRepository },
    SetSubAccountMenuHandler,
    SetSubAccountMenuByStaffHandler,
    GetSubAccountMenuHandler,
    GetSubAccountMenuForStaffHandler,
    GetInHousePayerHandler,
    SubAccountMenuWriting,
    { provide: SubAccountMenuRepository, useClass: PrismaSubAccountMenuRepository },
    { provide: SubAccountMenuReader, useClass: PrismaSubAccountMenuReader },
    { provide: SubAccountMenuAccessReader, useClass: PrismaSubAccountMenuAccessReader },
    SetPrincipalSitesMenuHandler,
    SetPrincipalSitesMenuByStaffHandler,
    SetSubAccountMenuStateHandler,
    SetSubAccountMenuStateByStaffHandler,
    SetInHousePayerHandler,
    GetPrincipalSitesMenuHandler,
    GetPrincipalSitesMenuForStaffHandler,
    { provide: PrincipalSitesMenuRepository, useClass: PrismaPrincipalSitesMenuRepository },
    { provide: PrincipalSitesMenuReader, useClass: PrismaPrincipalSitesMenuReader },
    { provide: StaffDirectory, useClass: StaffBlockDirectory },
    { provide: CompanyContactRepository, useClass: PrismaCompanyContactRepository },
    { provide: CompanyAddressRepository, useClass: PrismaCompanyAddressRepository },
    { provide: CompanyAddressReader, useClass: PrismaCompanyAddressReader },
    // La procédure de livraison d'une adresse (plan `procedure-de-livraison.md`) :
    // un dépôt pour l'agrégat, deux lectures étroites pour l'écran et la photo.
    { provide: DeliveryProcedureRepository, useClass: PrismaDeliveryProcedureRepository },
    // Sérialise les écritures d'une même procédure : il ne vit que sous l'unité de travail.
    { provide: DeliveryProcedureLock, useClass: PrismaDeliveryProcedureLock },
    { provide: DeliveryProcedureReader, useClass: PrismaDeliveryProcedureReader },
    { provide: DeliveryStepPhotoLocator, useClass: PrismaDeliveryStepPhotoLocator },
    GetDeliveryProcedureHandler,
    GetDeliveryStepPhotoHandler,
    AddDeliveryStepHandler,
    ReviseDeliveryStepHandler,
    RemoveDeliveryStepHandler,
    ReorderDeliveryStepsHandler,
    GetDeliveryProcedureForStaffHandler,
    GetDeliveryStepPhotoForStaffHandler,
    AddDeliveryStepByStaffHandler,
    ReviseDeliveryStepByStaffHandler,
    RemoveDeliveryStepByStaffHandler,
    ReorderDeliveryStepsByStaffHandler,
    { provide: MembershipReader, useClass: PrismaMembershipReader },
    { provide: CompanyNameReader, useClass: PrismaCompanyNameReader },
    { provide: CompanySalesIdentityReader, useClass: PrismaCompanySalesIdentityReader },
    { provide: AccountReader, useClass: PrismaAccountReader },
    {
      // 🔴 **En production, l'adaptateur Auth0 et lui seul** — avec ou sans M2M.
      // Sans M2M il refuse clairement, plutôt que de fabriquer des identités
      // fantômes chez un vrai client (fail-closed). C'est la règle qui ne bouge
      // pas, et ce provider commence par elle.
      //
      // Hors production, le choix se fait sur le SUJET et non sur la
      // configuration (`SubjectRoutedCustomerIdentity`, 2026-09-22). Il se
      // faisait sur « le M2M est-il renseigné ? », alors que l'incompatibilité
      // est par compte : renseigner un secret rendait définitivement
      // inutilisables les comptes déjà ouverts en `dev|…`, sans rien pour
      // l'expliquer. Sans M2M, il n'y a rien à router — l'adaptateur de
      // développement est le seul qui puisse répondre.
      provide: CustomerIdentityPort,
      inject: [
        AppConfig,
        Auth0CustomerIdentity,
        DevCustomerIdentity,
        SubjectRoutedCustomerIdentity,
      ],
      useFactory: (
        config: AppConfig,
        auth0: Auth0CustomerIdentity,
        dev: DevCustomerIdentity,
        routed: SubjectRoutedCustomerIdentity,
      ): CustomerIdentityPort => {
        if (config.isProduction()) {
          return auth0;
        }
        return config.auth0ManagementCredentials() !== null ? routed : dev;
      },
    },
    Auth0CustomerIdentity,
    DevCustomerIdentity,
    SubjectRoutedCustomerIdentity,
    { provide: SupportRequestRepository, useClass: PrismaSupportRequestRepository },
    { provide: SupportRequestReader, useClass: PrismaSupportRequestReader },
    SupportRequestedMail,
    OnCompanyDeclaredResolveNaf,
    SweepMissingNafHandler,
    { provide: CompaniesWithoutNafReader, useClass: PrismaCompaniesWithoutNafReader },
    { provide: CompanyNafWriter, useClass: PrismaCompanyNafWriter },
    { provide: EstablishmentDirectory, useClass: RechercheEntreprisesEstablishmentDirectory },
    // **Le port de résolution du principal**, tenu par ce domaine. C'est lui qui
    // sait ce qu'est un client chez nous : la couche technique ne fait que
    // prouver le `sub`, et le guard global — déclaré à la racine de composition
    // — les met bout à bout.
    //
    // Depuis le 2026-11-04 (L4, `qui-est-le-client.md`), le guard lit
    // le résolveur GARDÉ en mémoire, qui enveloppe celui de la base et ne
    // relit qu'au mouvement de l'estampille.
    CustomerPrincipalResolver,
    { provide: TrackedPrincipalResolver, useExisting: CustomerPrincipalResolver },
    { provide: PrincipalStampReader, useClass: PrismaPrincipalStampReader },
    CachedPrincipalResolver,
    { provide: PrincipalResolver, useExisting: CachedPrincipalResolver },
    // Ce qu'on fait d'un `sub` inconnu sous une adresse connue (2026-10-09).
    UnknownSubjectAdmission,
    // L'invité qui devient le compte à sa première entrée (R1, 2026-10-11).
    GuestAccountClaim,
    MembershipAcceptance,
    // Le bypass d'impersonation de développement demandait `prisma.user` depuis
    // `platform/auth`. La table est ici, l'adaptateur aussi.
    { provide: ImpersonationSubjects, useClass: PrismaImpersonationSubjects },
    // Les avis au principal (plan-notifications-sous-comptes.md, §3) : les
    // tables sont ici, le contexte `sub-account-notices/` les lit par ces ports.
    { provide: AcceptedMembersReader, useClass: PrismaAcceptedMembersReader },
    { provide: CompanyParentReader, useClass: PrismaCompanyParentReader },
    { provide: SitePrincipalLock, useClass: PrismaSitePrincipalLock },
    { provide: CompanyRowLock, useClass: PrismaCompanyRowLock },
    { provide: SiretHolderReader, useClass: PrismaSiretHolderReader },
    SiteGesturePublisher,
    { provide: CompanyLifecycleReader, useClass: PrismaCompanyLifecycleReader },
    { provide: SubAccountNoticeRulesReader, useClass: PrismaSubAccountNoticeRulesReader },
    { provide: SubAccountNoticeRulesWriter, useClass: PrismaSubAccountNoticeRulesWriter },
    { provide: SubAccountNoticeSwitchReader, useClass: PrismaSubAccountNoticeSwitchReader },
    { provide: SubAccountNoticeSwitchWriter, useClass: PrismaSubAccountNoticeSwitchWriter },
    // Les codes postaux de livraison, que le réglage des zones rapproche (2026-10-20).
    { provide: DeliveryPostalCodesReader, useClass: PrismaDeliveryPostalCodesReader },
  ],
  // `StaffDirectory` : l'accès aux fonctionnalités fige l'auteur d'un écart par
  // le même port que la certification d'un KBIS (2026-09-14).
  exports: [
    // Le client d'un événement, relié par `appBootstrap/wiring/events/`.
    AccountEventCustomers,
    // Le numéro des comptes clients, relié au registre par `appBootstrap/wiring/platform/day-version-sources.module.ts`.
    CompaniesVersionSource,
    SiteGesturePublisher,
    // N4e (2026-10-20) : les paniers récurrents nomment leur site et murent
    // leurs gestes par le rattachement ACTUEL.
    CompanyNameReader,
    // Les faits des paniers récurrents figent le principal de leur site sous
    // le verrou de sa ligne, comme tout geste de site.
    SitePrincipalLock,
    // L'export des ventes nomme les sociétés et lit leur code NAF, par lot.
    CompanySalesIdentityReader,
    MembershipReader,
    ImpersonationSubjects,
    PrincipalResolver,
    StaffDirectory,
    DeliveryStepPhotoLocator,
    CommerceDeliveryAddressPointCorrector,
    AcceptedMembersReader,
    CompanyParentReader,
    CompanyLifecycleReader,
    SubAccountNoticeRulesReader,
    SubAccountNoticeRulesWriter,
    SubAccountNoticeSwitchReader,
    SubAccountNoticeSwitchWriter,
    DeliveryPostalCodesReader,
    // Les réponses par e-mail (plan `plan-reponses-par-e-mail.md`, R2) :
    // le compte d'une adresse, par la règle des comptes (`findAccountByEmail`).
    CompanyMemberRepository,
    // La commande d'un particulier notée au comptoir vérifie la fiche choisie
    // (commande-particulier-reglee-en-boutique.md, § 3).
    // Les brouillons de commande des particuliers montrent leur personne.
    ParticularRecordsReader,
    ParticularStandingReader,
    // Le public des promotions d'une fiche saisie par l'équipe (plan-fiche-comptoir-et-promotions.md).
    ParticularLoginReader,
    // La lecture publiée de la nature « maison » (restaurants-maison.md) :
    // les passations la liront pour décider du régime d'une commande.
    InHousePayerReader,
    InHousePayersReader,
    // Les payeurs maison d'un mois et les périodes d'un payeur (D9) : le
    // récapitulatif des BL les lit pour ses issues et ses mois manqués.
    InHouseMonthPayersReader,
    InHousePeriodsReader,
    // La carte d'un sous-compte, nommée par la page « Qui commande » (§ 3.7).
    SubAccountMenuReader,
  ],
})
export class AccountModule {}
