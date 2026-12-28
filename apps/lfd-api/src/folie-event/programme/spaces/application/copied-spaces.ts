import { Injectable } from "@nestjs/common";

import { PlaceSpaces } from "../../../../seating/channels/places/index.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { VENUE_SUBJECT } from "../../venue/domain/venue-facts.js";
import { effectiveSpaces, type SpaceHolder } from "../domain/entities/space-choice.js";
import { SpaceChoiceRepository } from "../domain/ports/space-choice.repository.js";
import { SpaceHolders } from "../domain/ports/space-holders.js";

/**
 * **La copie d'un événement se tient au même endroit que l'original.** Une date copiée
 * emporte les espaces de son événement récurrent : la copie, elle, n'en suit aucun. Dans un
 * autre lieu, rien ne suit, et un espace archivé depuis ne se recopie pas.
 */
@Injectable()
export class CopiedSpaces {
  constructor(
    private readonly holders: SpaceHolders,
    private readonly choices: SpaceChoiceRepository,
    private readonly spaces: PlaceSpaces,
  ) {}

  /** Dans la transaction qui vient d'écrire la copie. */
  async copy(sourceId: string, copyId: string, scope: CompanyScope): Promise<void> {
    const [from, to] = [eventHolder(sourceId), eventHolder(copyId)];
    const held = await this.holders.of([from, to], scope.legalEntityIds);
    const source = held.find(({ holder }) => holder.id === sourceId);
    const copy = held.find(({ holder }) => holder.id === copyId);
    if (source === undefined || copy === undefined || copy.venueId === null) {
      return;
    }
    const offered = await this.spaces.in(VENUE_SUBJECT, [copy.venueId]);
    const active = offered.filter(({ archived }) => !archived);
    const spaceIds = effectiveSpaces(source.own, source.recurring, active).map(({ id }) => id);
    if (spaceIds.length === 0) {
      return;
    }
    const choice = await this.choices.load(to, copy.legalEntityId);
    choice.choose(spaceIds, active, copy.version, copy.title);
    await this.choices.save(choice);
  }
}

function eventHolder(id: string): SpaceHolder {
  return { type: "event", id };
}
