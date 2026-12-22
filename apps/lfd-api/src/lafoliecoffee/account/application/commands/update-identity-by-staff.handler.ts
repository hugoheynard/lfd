import { Clock } from "../../../../platform/time/clock.js";
import { BillingNatureNeighboursReader } from "../../domain/ports/billing-nature-neighbours.reader.js";
import { ensureBillingNatureKept } from "../../domain/services/billing-nature-kept.js";
import { InHousePayerReader } from "../../domain/ports/in-house-payer.reader.js";
import { ensureInHouseStaysPrivate } from "../../domain/services/in-house-billing-follow.js";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { CompanySiretSetEvent } from "../../domain/events/company-siret-set.event.js";
import { CompanyStepReachedEvent } from "../../domain/events/company-step-reached.event.js";
import { CompanyIdentityCorrectedEvent } from "../../domain/events/staff-acts.event.js";
import { companyNamed } from "../../domain/events/journal-names.js";
import { CompanyRepository } from "../../domain/ports/company.repository.js";
import { UpdateIdentityByStaffCommand } from "./update-identity-by-staff.command.js";

/**
 * Édite l'identité d'une société, à la place du client.
 *
 * Handler **staff** (Porte B) des pièces d'activation. Il ne rejoue **aucun mur
 * membership** — l'auth staff (`AdminAuthGuard`) garde la route en amont, et le
 * staff n'est membre d'aucune société. Il délègue directement au même port
 * d'écriture que son homologue client : la logique de persistance n'est écrite
 * qu'une fois, seul le mur diffère.
 */
@CommandHandler(UpdateIdentityByStaffCommand)
export class UpdateIdentityByStaffHandler implements ICommandHandler<
  UpdateIdentityByStaffCommand,
  void
> {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly neighbours: BillingNatureNeighboursReader,
    private readonly clock: Clock,
    private readonly inHouse: InHousePayerReader,
    private readonly durable: DurablePublisher,
  ) {}

  async execute(command: UpdateIdentityByStaffCommand): Promise<void> {
    const company = await this.companies.load(command.companyId);
    if (company === null) {
      throw new CompanyNotFoundError(command.companyId);
    }
    const vatBefore = company.vatNumber;
    const formBefore = company.formeJuridique;
    const siretBefore = company.siretDigits;
    // Le back-office **corrige** là où le client ne fait que compléter : une
    // faute de frappe saisie au comptoir restait gravée, et le compte portait
    // une identité fausse sans recours. Un champ vide ne réécrit rien.
    const identity = {
      raisonSociale: command.payload.raisonSociale,
      formeJuridique: command.payload.formeJuridique,
      siret: command.payload.siret,
      siren: command.payload.siren,
    };
    // Rejouer le geste ne change rien : ni écriture, ni fait au journal.
    if (!company.correctIdentity(command.payload)) {
      return;
    }
    // Après la méthode métier : un rejeu à l'identique n'a rien changé et
    // sort au-dessus, il ne devient pas un refus.
    company.ensureReadAt(command.expectedRevision);
    // Un suivi `billing` relie deux comptes de même nature : la correction ne le défait pas.
    ensureBillingNatureKept({
      companyId: command.companyId,
      formBefore,
      formAfter: company.formeJuridique,
      neighbours: await this.neighbours.neighboursOf(command.companyId, this.clock.now()),
    });
    // Un restaurant maison n'est pas un organisme public (D3) : lu seulement quand la forme le rend public.
    if (company.isPublic && company.formeJuridique !== formBefore) {
      ensureInHouseStaysPrivate({
        companyId: command.companyId,
        inHouse: await this.inHouse.isInHousePayer(command.companyId),
        isPublicAfter: true,
      });
    }
    await this.uow.run(async () => {
      await this.companies.save(company);
      await this.events.publishTraced(
        new CompanyIdentityCorrectedEvent(companyNamed(command.companyId, company), identity),
      );
      // Pièce « TVA » franchie dès qu'un numéro est présent (une fois par société et étape).
      if (company.vatNumber !== "" && company.vatNumber !== vatBefore) {
        await this.durable.publish(
          new CompanyStepReachedEvent(
            command.companyId,
            company.displayName(),
            "vat",
          ).durableFact(),
        );
      }
    });

    if (company.siretDigits !== "" && company.siretDigits !== siretBefore) {
      this.events.publish(new CompanySiretSetEvent(command.companyId));
    }
  }
}
