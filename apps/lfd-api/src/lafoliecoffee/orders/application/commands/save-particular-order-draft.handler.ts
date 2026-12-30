import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ParticularStandingReader } from "../../../account/domain/ports/particular-standing.reader.js";
import { ParticularOrderDraftRepository } from "../../domain/ports/particular-order-draft.repository.js";
import { ensureParticular } from "../services/particular-buyer-wall.js";
import { SaveParticularOrderDraftCommand } from "./save-particular-order-draft.command.js";

/**
 * Enregistre le brouillon d'un particulier — création ou remplacement. **La
 * seule règle est que la fiche soit celle d'un particulier**, comme à la
 * passation ; rien n'est vérifié du contenu, une saisie interrompue est
 * incomplète par nature.
 */
@CommandHandler(SaveParticularOrderDraftCommand)
export class SaveParticularOrderDraftHandler implements ICommandHandler<
  SaveParticularOrderDraftCommand,
  void
> {
  constructor(
    private readonly drafts: ParticularOrderDraftRepository,
    private readonly particulars: ParticularStandingReader,
  ) {}

  async execute(command: SaveParticularOrderDraftCommand): Promise<void> {
    await ensureParticular(this.particulars, command.buyerUserId);
    await this.drafts.save(command.buyerUserId, command.payload, command.savedByStaffId);
  }
}
