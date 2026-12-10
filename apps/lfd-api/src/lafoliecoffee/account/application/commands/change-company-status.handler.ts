import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { CompanyStatusChangedByStaffEvent } from "../../domain/events/staff-acts.event.js";
import { companyNamed } from "../../domain/events/journal-names.js";
import type { Company } from "../../domain/entities/company.js";
import { AccountHierarchyLock } from "../../domain/ports/account-hierarchy.lock.js";
import { CompanyRepository } from "../../domain/ports/company.repository.js";
import { StaffDirectory } from "../../domain/ports/staff-directory.js";
import { CarriedSitesCascade } from "../services/carried-sites-cascade.js";
import { staffTraceOf } from "../services/staff-trace-of.js";
import { ChangeCompanyStatusCommand } from "./change-company-status.command.js";

/**
 * Suspend, réactive ou résilie un compte. Le handler ne décide de rien : il
 * charge, délègue la transition à l'**agrégat** — c'est lui qui sait d'où on a
 * le droit de venir — puis persiste. Aucun mur membership : l'auth staff garde
 * la route en amont.
 *
 * Le **motif** exigé par le contrat part dans le fait journalisé : c'est là
 * qu'on relit pourquoi un compte a été suspendu ou résilié (« Doublon »).
 *
 * **Les sites portés** : un principal redevenu actif porte ses sites en
 * attente qui suivent sa facturation — créés pendant la suspension, ils
 * s'activent dans la même transaction, au nom de l'agent. La cascade suit
 * l'état atteint, pas l'action : seul un principal actif porte, et chaque
 * site retranche le reste (`Company.activateAsCarried`). Le verrou de la
 * hiérarchie est pris avant toute lecture, comme pour l'activation.
 */
@CommandHandler(ChangeCompanyStatusCommand)
export class ChangeCompanyStatusHandler implements ICommandHandler<
  ChangeCompanyStatusCommand,
  void
> {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly lock: AccountHierarchyLock,
    private readonly staff: StaffDirectory,
    private readonly cascade: CarriedSitesCascade,
  ) {}

  async execute(command: ChangeCompanyStatusCommand): Promise<void> {
    const by = await staffTraceOf(this.staff, command.staffUserId);
    // Suspendre coupe l'accès, résilier ferme le compte : deux gestes dont on
    // vient demander l'auteur, souvent par téléphone et le jour même.
    await this.uow.run(async () => {
      await this.lock.acquire();
      const company = await this.companies.load(command.companyId);
      if (company === null) {
        throw new CompanyNotFoundError(command.companyId);
      }
      apply(company, command.action);
      await this.companies.save(company);
      await this.events.publishTraced(
        new CompanyStatusChangedByStaffEvent(
          companyNamed(command.companyId, company),
          command.action,
          command.reason,
        ),
      );
      if (company.status === "active") {
        await this.cascade.activateSitesOf(command.companyId, by);
      }
    });
  }
}

/** Une action de fiche vers la méthode d'agrégat qui la porte. */
function apply(company: Company, action: ChangeCompanyStatusCommand["action"]): void {
  if (action === "suspend") {
    // Décision humaine : elle ne se lèvera pas toute seule (cf. SuspensionCause).
    company.suspend("staff");
    return;
  }
  if (action === "reactivate") {
    company.reactivate();
    return;
  }
  company.terminate();
}
