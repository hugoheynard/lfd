import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntitiesInService } from "../../../../legal-entities/channels/readings/entities-in-service.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StaffContacts } from "../../../../staff/directory/domain/staff-contacts.js";
import { COMPANY_ACCESS_FACTS, COMPANY_ACCESS_SUBJECT } from "../domain/company-access-facts.js";
import type { AccessHolder, GrantableCompany } from "../domain/entities/company-access.js";
import {
  CompanyNotFoundError,
  ManagerNotFoundError,
} from "../domain/errors/company-access-errors.js";
import { CompanyAccessRepository } from "../domain/ports/company-access.repository.js";
import { holderName } from "./access-support.js";

export class GrantCompanyAccessCommand {
  constructor(
    readonly staffUserId: string,
    readonly legalEntityId: string,
  ) {}
}

/** Ouvre une société à une personne ; déjà ouverte, rien ne s'écrit ni ne se journalise. */
@CommandHandler(GrantCompanyAccessCommand)
export class GrantCompanyAccessHandler implements ICommandHandler<GrantCompanyAccessCommand, void> {
  constructor(
    private readonly accesses: CompanyAccessRepository,
    private readonly people: StaffContacts,
    private readonly inService: EntitiesInService,
    private readonly names: EntityNames,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ staffUserId, legalEntityId }: GrantCompanyAccessCommand): Promise<void> {
    const holder = await this.holder(staffUserId);
    const company = await this.company(legalEntityId);
    await this.uow.run(async () => {
      const access = await this.accesses.load(staffUserId);
      if (!access.grant(company, holder)) {
        return;
      }
      await this.accesses.save(access, this.clock.now());
      await this.journal.append({
        type: COMPANY_ACCESS_FACTS.granted,
        subjectType: COMPANY_ACCESS_SUBJECT,
        subjectId: staffUserId,
        payload: { subjectLabel: holder.name, legalEntityId, legalEntity: company.name },
      });
    });
  }

  private async holder(staffUserId: string): Promise<AccessHolder> {
    const contact = (await this.people.contactsOf([staffUserId])).get(staffUserId);
    if (contact === undefined) {
      throw new ManagerNotFoundError(staffUserId);
    }
    return { name: holderName(contact, staffUserId), active: contact.active };
  }

  private async company(id: string): Promise<GrantableCompany> {
    const [names, inService] = await Promise.all([this.names.namesOf([id]), this.inService.list()]);
    const name = names.get(id);
    if (name === undefined) {
      throw new CompanyNotFoundError(id);
    }
    return { id, name, inService: inService.some((entity) => entity.id === id) };
  }
}
