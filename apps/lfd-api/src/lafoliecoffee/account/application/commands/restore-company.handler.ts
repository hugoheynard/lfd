import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { DeletedCompanySiretTakenError } from "../../domain/errors/deletion-errors.js";
import { CompanyRestoredEvent } from "../../domain/events/company-deletion.events.js";
import { companyNamed } from "../../domain/events/journal-names.js";
import { CompanyRepository } from "../../domain/ports/company.repository.js";
import { CompanyRowLock } from "../../domain/ports/company-row.lock.js";
import { SiretHolderReader } from "../../domain/ports/siret-holder.reader.js";
import { RestoreCompanyCommand } from "./restore-company.command.js";

/**
 * Restaure un compte supprimé : l'agrégat refuse un compte qui ne l'est pas. Sous
 * le même verrou de ligne que la suppression : deux clics simultanés ne
 * journalisent pas deux restaurations.
 *
 * Le SIRET d'un compte supprimé est libre : un autre compte a pu le reprendre.
 * La restauration refuse alors, en nommant ce compte — deux comptes non
 * supprimés ne portent jamais le même SIRET.
 *
 * @throws {DeletedCompanySiretTakenError} le SIRET est porté par un autre compte non supprimé.
 */
@CommandHandler(RestoreCompanyCommand)
export class RestoreCompanyHandler implements ICommandHandler<RestoreCompanyCommand, void> {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly lock: CompanyRowLock,
    private readonly siretHolders: SiretHolderReader,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: RestoreCompanyCommand): Promise<void> {
    await this.uow.run(async () => {
      if (!(await this.lock.lock(command.companyId))) {
        throw new CompanyNotFoundError(command.companyId);
      }
      const company = await this.companies.load(command.companyId);
      if (company === null) {
        throw new CompanyNotFoundError(command.companyId);
      }
      company.restore();
      await this.refuseTakenSiret(command.companyId, company.siretDigits);
      await this.companies.save(company);
      await this.events.publishTraced(
        new CompanyRestoredEvent(companyNamed(command.companyId, company)),
      );
    });
  }

  private async refuseTakenSiret(companyId: string, siret: string): Promise<void> {
    if (siret === "") {
      return;
    }
    const holder = await this.siretHolders.activeHolderOtherThan(siret, companyId);
    if (holder !== null) {
      throw new DeletedCompanySiretTakenError(companyId, siret, holder);
    }
  }
}
