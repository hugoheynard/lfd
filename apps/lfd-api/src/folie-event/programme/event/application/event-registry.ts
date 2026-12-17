import { Injectable } from "@nestjs/common";
import { instantToLocal } from "@lfd/contracts";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { EventIdentity } from "../domain/entities/event.js";
import { EventNumbers } from "../domain/ports/event-numbers.js";
import { EventSlugs } from "../domain/ports/event-slugs.js";
import { eventNumber } from "../domain/value-objects/event-number.js";
import { proposedSlugs } from "../domain/value-objects/event-slug.js";

/** L'identité d'un événement neuf : son identifiant, son numéro, et une adresse libre. */
@Injectable()
export class EventRegistry {
  constructor(
    private readonly ids: IdGenerator,
    private readonly numbers: EventNumbers,
    private readonly slugs: EventSlugs,
    private readonly clock: Clock,
  ) {}

  nextId(): string {
    return this.ids.next();
  }

  /** À appeler dans la transaction qui crée l'événement. L'année est celle de Paris. */
  async identity(legalEntityId: string): Promise<EventIdentity> {
    const year = Number(instantToLocal(this.clock.now()).day.slice(0, 4));
    const number = eventNumber(year, await this.numbers.next(year));
    return { id: this.ids.next(), number, legalEntityId };
  }

  async freeSlug(title: string, number: string, day: string | null = null): Promise<string> {
    const [wished, unique] = proposedSlugs(title, number, day);
    return (await this.slugs.isTaken(wished)) ? unique : wished;
  }
}
