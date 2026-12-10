import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { PrimaryContactChangedByStaffEvent } from "../../domain/events/staff-contact-acts.event.js";
import { companyNamed } from "../../domain/events/journal-names.js";
import { CompanyRepository } from "../../domain/ports/company.repository.js";
import { HolderAccountEmailReader } from "../../domain/ports/holder-account-email.reader.js";
import { ContactDetails } from "../../domain/value-objects/contact-details.js";
import { UpdatePrimaryContactByStaffCommand } from "./update-primary-contact-by-staff.command.js";
import { PRIMARY_CONTACT_CHANGED } from "../../domain/events/site-gesture.fact.js";
import { SiteGesturePublisher } from "../services/site-gesture.publisher.js";
import { AccountHierarchyLock } from "../../domain/ports/account-hierarchy.lock.js";
import { StaffDirectory } from "../../domain/ports/staff-directory.js";
import { CarriedSiteActivation } from "../services/carried-site-activation.js";
import { staffTraceOf } from "../services/staff-trace-of.js";

/**
 * Le **détenteur** de la société, édité par le staff.
 *
 * Il vit aplati sur l'agrégat (ce n'est pas un `CompanyContact`), d'où le
 * passage par `changePrimaryContact` plutôt que par le dépôt de contacts.
 *
 * Un numéro saisi peut porter le site (cf. `AddContactByStaffHandler`) : le
 * verrou de la hiérarchie est pris avant toute lecture, et la fiche se relit
 * sous lui.
 */
@CommandHandler(UpdatePrimaryContactByStaffCommand)
export class UpdatePrimaryContactByStaffHandler implements ICommandHandler<
  UpdatePrimaryContactByStaffCommand,
  void
> {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly gestures: SiteGesturePublisher,
    private readonly holderAccounts: HolderAccountEmailReader,
    private readonly lock: AccountHierarchyLock,
    private readonly staff: StaffDirectory,
    private readonly carried: CarriedSiteActivation,
  ) {}

  async execute(command: UpdatePrimaryContactByStaffCommand): Promise<void> {
    const details = ContactDetails.create(command.details);
    const by = await staffTraceOf(this.staff, command.staffUserId);
    await this.uow.run(async () => {
      await this.lock.acquire();
      const company = await this.companies.load(command.companyId);
      if (company === null) {
        throw new CompanyNotFoundError(command.companyId);
      }
      const holderAccountEmail = await this.holderAccounts.holderAccountEmailOf(command.companyId);
      // Rejouer le geste ne change rien : ni écriture, ni fait au journal.
      if (!company.changePrimaryContact(details, holderAccountEmail)) {
        return;
      }
      // Après la méthode métier : un rejeu à l'identique n'a rien changé et
      // sort au-dessus, il ne devient pas un refus.
      company.ensureReadAt(command.expectedRevision);
      await this.companies.save(company);
      await this.gestures.publish({
        type: PRIMARY_CONTACT_CHANGED,
        site: companyNamed(command.companyId, company),
        subjectId: command.companyId,
        actor: { kind: "team" },
      });
      await this.events.publishTraced(
        new PrimaryContactChangedByStaffEvent(companyNamed(command.companyId, company)),
      );
      await this.carried.tryActivate(command.companyId, by);
    });
  }
}
