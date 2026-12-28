import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StaffContacts } from "../../../../staff/directory/domain/staff-contacts.js";
import { COMPANY_ACCESS_FACTS, COMPANY_ACCESS_SUBJECT } from "../domain/company-access-facts.js";
import { CompanyAccessRepository } from "../domain/ports/company-access.repository.js";
import { holderName } from "./access-support.js";

export class RevokeCompanyAccessCommand {
  constructor(
    readonly staffUserId: string,
    readonly legalEntityId: string,
  ) {}
}

/**
 * Retire une société à une personne ; ce qu'elle n'avait pas ne s'écrit pas.
 *
 * Aucun refus sur une personne sortie de l'annuaire, suspendue, ou sur une
 * société archivée : un accès de trop doit toujours pouvoir se fermer.
 */
@CommandHandler(RevokeCompanyAccessCommand)
export class RevokeCompanyAccessHandler implements ICommandHandler<
  RevokeCompanyAccessCommand,
  void
> {
  constructor(
    private readonly accesses: CompanyAccessRepository,
    private readonly people: StaffContacts,
    private readonly names: EntityNames,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute({ staffUserId, legalEntityId }: RevokeCompanyAccessCommand): Promise<void> {
    const [contacts, names] = await Promise.all([
      this.people.contactsOf([staffUserId]),
      this.names.namesOf([legalEntityId]),
    ]);
    await this.uow.run(async () => {
      const access = await this.accesses.load(staffUserId);
      if (!access.revoke(legalEntityId)) {
        return;
      }
      await this.accesses.save(access, this.clock.now());
      await this.journal.append({
        type: COMPANY_ACCESS_FACTS.revoked,
        subjectType: COMPANY_ACCESS_SUBJECT,
        subjectId: staffUserId,
        payload: {
          subjectLabel: holderName(contacts.get(staffUserId), staffUserId),
          legalEntityId,
          legalEntity: names.get(legalEntityId) ?? null,
        },
      });
    });
  }
}
