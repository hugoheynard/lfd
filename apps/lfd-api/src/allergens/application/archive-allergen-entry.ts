import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../platform/database/unit-of-work.js";
import { Clock } from "../../platform/time/clock.js";
import { ALLERGEN_EVENTS, AllergensJournal } from "../journal/allergens-journal.js";
import { AllergenEntryRepository } from "../domain/ports/allergen-entry.repository.js";
import { requireEntry } from "./allergen-support.js";
import { AllergenListFollower } from "../channels/followers/allergen-list-follower.js";

export class ArchiveAllergenEntryCommand {
  constructor(readonly id: string) {}
}

/**
 * Retire un allergène maison de ce qu'on **propose**, jamais de ce qu'on
 * **reconnaît** (D2 bis).
 *
 * Les déclarations qui le citent restent valides et relisibles : invalider
 * l'étiquette d'un produit déjà servi n'est pas ce que le staff décide en
 * archivant une ligne. C'est le catalogue de saisie qui cesse de l'offrir ;
 * `knownCodes()` continue de le connaître.
 *
 * Le refus sur une entrée officielle vient de l'agrégat — ici, l'archivage EST
 * la suppression, et la suppression d'un code GS1 est interdite.
 */
@CommandHandler(ArchiveAllergenEntryCommand)
export class ArchiveAllergenEntryHandler implements ICommandHandler<
  ArchiveAllergenEntryCommand,
  void
> {
  constructor(
    private readonly entries: AllergenEntryRepository,
    private readonly journal: AllergensJournal,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly follower: AllergenListFollower,
  ) {}

  async execute(command: ArchiveAllergenEntryCommand): Promise<void> {
    const entry = await requireEntry(this.entries, command.id);
    // Rejouer le geste ne change rien : ni fait au journal, ni réémission du
    // catalogue entier.
    if (!entry.archive(this.clock.now())) {
      return;
    }
    const archived = entry.snapshot();

    await this.uow.run(async () => {
      const ticket = await this.journal.trace({
        type: ALLERGEN_EVENTS.allergenEntryArchived,
        subjectType: "allergen_entry",
        subjectId: archived.id,
        // Le code et le libellé voyagent avec le fait : une entrée archivée sort
        // des écrans, et l'historique ne doit pas se réduire à un identifiant
        // qu'on ne peut plus résoudre nulle part.
        payload: { subjectLabel: archived.name.fr, code: archived.code, name: archived.name },
      });
      await this.entries.save(entry, ticket);
    });
    await this.follower.listChanged();
  }
}
