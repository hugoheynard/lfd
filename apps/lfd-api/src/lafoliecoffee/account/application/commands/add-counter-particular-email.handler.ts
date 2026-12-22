import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { CounterParticularNotFoundError } from "../../domain/errors/particular-errors.js";
import { CounterParticularFileRepository } from "../../domain/ports/counter-particular-file.repository.js";
import { EmailAddressHolders } from "../../domain/ports/email-address-holders.js";
import { EmailAddress } from "../../domain/value-objects/email-address.js";
import { AddCounterParticularEmailCommand } from "./add-counter-particular-email.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const ADD_PARTICULAR_EMAIL_GESTURE = "account.add-counter-particular-email";

/**
 * Ajoute l'adresse d'une fiche particulier ouverte sans e-mail — une adresse,
 * une fiche : refusée si n'importe quelle autre fiche la porte déjà.
 *
 * La lecture du porteur et l'écriture se font sous le verrou de transaction
 * de l'adresse normalisée (`EmailAddressHolders`) : deux comptoirs ne posent
 * pas la même adresse sur deux fiches. Une fois par intention.
 *
 * `@sans-journal` l'auteur et l'instant sont gardés au registre des
 * intentions, dans la transaction de l'écriture ; le sujet n'y range que
 * l'empreinte de l'adresse.
 *
 * @throws {InvalidEmailError} l'adresse n'en est pas une.
 * @throws {CounterParticularNotFoundError} la fiche n'existe pas.
 * @throws {CounterParticularIsMemberError | CounterParticularConnectableError | CounterParticularHasEmailError}
 *   la fiche n'est pas une fiche particulier sans adresse et sans connexion.
 * @throws {CounterParticularEmailTakenError} une autre fiche porte l'adresse.
 */
@CommandHandler(AddCounterParticularEmailCommand)
export class AddCounterParticularEmailHandler implements ICommandHandler<
  AddCounterParticularEmailCommand,
  void
> {
  constructor(
    private readonly files: CounterParticularFileRepository,
    private readonly holders: EmailAddressHolders,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  async execute(command: AddCounterParticularEmailCommand): Promise<void> {
    const email = EmailAddress.create(command.email);
    await this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: ADD_PARTICULAR_EMAIL_GESTURE,
        subject: intentSubject(command.userId, { email: email.value }),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const holder = await this.holders.holderUnderLock(email);
          const file = await this.files.load(command.userId);
          if (file === null) {
            throw new CounterParticularNotFoundError(command.userId);
          }
          file.addEmail(email, holder);
          await this.files.save(file);
          await seal();
        }),
    );
  }
}
