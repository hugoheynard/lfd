import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import {
  OncePerIntent,
  readIntentBoolean,
  readIntentChoice,
  type IntentCodec,
} from "../../../../platform/intent/once-per-intent.js";
import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { CompanyHasNoHolderAccountError } from "../../domain/errors/holder-transfer-errors.js";
import { companyNamed, contactRef } from "../../domain/events/journal-names.js";
import { CompanyOwnershipTransferredEvent } from "../../domain/events/ownership-transferred.event.js";
import { CompanyMemberRepository } from "../../domain/ports/company-member.repository.js";
import { CompanyOwnershipTransfer } from "../../domain/ports/company-ownership-transfer.js";
import { CompanyRepository } from "../../domain/ports/company.repository.js";
import { ContactDetails } from "../../domain/value-objects/contact-details.js";
import type { Company } from "../../domain/entities/company.js";
import { AccountAccessOpener, type AccessOpening } from "../services/account-access-opener.js";
import { ChangeHolderEmailCommand } from "./change-holder-email.command.js";

/** Les issues du geste : rien à faire (même compte), ou détention transférée. */
const HOLDER_CHANGE_OUTCOMES = ["unchanged", "transferred"] as const;

/** Ce que le geste rapporte — ce que l'écran ne peut pas deviner. */
export interface HolderEmailChanged {
  /** `unchanged` : la nouvelle adresse est déjà celle du compte détenteur. */
  readonly outcome: (typeof HOLDER_CHANGE_OUTCOMES)[number];
  /** Faux si le prestataire n'a pas accepté l'e-mail au nouveau détenteur, ou s'il n'avait pas à partir. */
  readonly mailAccepted: boolean;
}

const GESTURE = "account.change-holder-email";

/** Le résultat gardé par intention, relu et vérifié au rejeu. */
const HOLDER_CHANGE_REPLAY: IntentCodec<HolderEmailChanged> = {
  write: (result) => ({ outcome: result.outcome, mailAccepted: result.mailAccepted }),
  read: (record, gesture) => ({
    outcome: readIntentChoice(record, "outcome", gesture, HOLDER_CHANGE_OUTCOMES),
    mailAccepted: readIntentBoolean(record, "mailAccepted", gesture),
  }),
};

const UNCHANGED: HolderEmailChanged = { outcome: "unchanged", mailAccepted: false };

/**
 * Change l'adresse du détenteur en **transférant la détention** au compte de
 * la nouvelle adresse.
 *
 * L'ordre est ce qui rend le geste sûr et rejouable :
 *
 * 1. **Même compte** (adresse normalisée) → rien, ni écriture ni fait.
 * 2. **L'accès d'abord**, rôle `admin` : l'ouverture d'accès rattache la cible
 *    tout de suite, hors transaction ; en `owner`, l'index
 *    `memberships_one_owner` la refuserait tant que l'ancien détient. Elle
 *    tient tous les cas de la cible — inconnue, invitée, active prouvée — et
 *    refuse l'adresse active non prouvée.
 * 3. **Une transaction** : rétrograder l'ancien, promouvoir la cible, la fiche
 *    (sous la révision lue), le fait. Si elle échoue, la cible reste
 *    gestionnaire — un état sûr, que le même geste achève.
 * 4. **L'e-mail en dernier**, après la validation : il n'annonce rien qui n'a
 *    pas eu lieu.
 *
 * `@hors-transaction` l'ouverture d'accès passe par le fournisseur d'identité
 * et l'e-mail par le bloc `mail`.
 */
@CommandHandler(ChangeHolderEmailCommand)
export class ChangeHolderEmailHandler implements ICommandHandler<
  ChangeHolderEmailCommand,
  HolderEmailChanged
> {
  constructor(
    private readonly companies: CompanyRepository,
    private readonly members: CompanyMemberRepository,
    private readonly ownership: CompanyOwnershipTransfer,
    private readonly access: AccountAccessOpener,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: ChangeHolderEmailCommand): Promise<HolderEmailChanged> {
    return this.intents.run(
      {
        actorId: command.actorStaffId,
        key: command.intentKey,
        gesture: GESTURE,
        subject: intentSubject(command.companyId, command.holder),
      },
      HOLDER_CHANGE_REPLAY,
      () => this.change(command),
    );
  }

  private async change(command: ChangeHolderEmailCommand): Promise<HolderEmailChanged> {
    const company = await this.companies.load(command.companyId);
    if (company === null) {
      throw new CompanyNotFoundError(command.companyId);
    }
    const contact = ContactDetails.create(command.holder);
    const owner = await this.members.findOwner(command.companyId);
    if (owner === null) {
      throw new CompanyHasNoHolderAccountError(command.companyId);
    }
    const target = await this.members.findAccountByEmail(contact.email.value);
    if (target?.userId === owner.userId) {
      return UNCHANGED;
    }
    // Avant tout effet de bord : un refus de l'agrégat ou une fiche lue à une
    // autre révision ne doivent pas laisser un accès ouvert pour rien.
    const formerContact = company.contact;
    company.transferHolder(contact);
    company.ensureReadAt(command.expectedRevision);

    const opened = await this.openTargetAccess(command, company, contact);
    await this.uow.run(async () => {
      const outcome = await this.ownership.transferOwnership(
        command.companyId,
        owner.userId,
        opened.userId,
      );
      if (outcome === "already_done") {
        return;
      }
      await this.companies.save(company);
      await this.events.publishTraced(
        new CompanyOwnershipTransferredEvent(
          companyNamed(command.companyId, company),
          formerContact === null ? { id: owner.userId } : contactRef(owner.userId, formerContact),
          contactRef(opened.userId, contact),
        ),
      );
    });
    return { outcome: "transferred", mailAccepted: await opened.announce() };
  }

  /** L'ouverture d'accès existante, en gestionnaire : la promotion vient ensuite. */
  private openTargetAccess(
    command: ChangeHolderEmailCommand,
    company: Company,
    contact: ContactDetails,
  ): Promise<AccessOpening> {
    return this.access.open({
      companyId: command.companyId,
      companyName: company.displayName(),
      email: contact.email.value,
      firstName: contact.firstName.value,
      lastName: contact.lastName.value,
      phone: contact.phone.value,
      // 🔴 `admin`, pas `owner` : rattachée tout de suite, la cible heurterait
      // l'index d'unicité tant que l'ancien détient. La transaction la promeut.
      role: "admin",
      invitedBy: command.actorStaffId,
      intentKey: command.intentKey,
    });
  }
}
