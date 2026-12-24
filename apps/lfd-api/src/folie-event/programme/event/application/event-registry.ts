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
    const year = this.currentYear();
    return this.identityOf(legalEntityId, year, await this.numbers.reserve(year, 1));
  }

  /** Autant d'identités qui se suivent, en une seule réservation. */
  async identities(legalEntityId: string, count: number): Promise<readonly EventIdentity[]> {
    const year = this.currentYear();
    const first = await this.numbers.reserve(year, count);
    return Array.from({ length: count }, (_, i) => this.identityOf(legalEntityId, year, first + i));
  }

  async freeSlug(title: string, number: string, day: string | null = null): Promise<string> {
    const [slug] = await this.freeSlugs([{ title, number, day }]);
    return slug ?? number.toLowerCase();
  }

  /**
   * Une adresse libre par date, dans le même ordre ; une seule lecture. Deux dates du lot
   * peuvent vouloir la même (deux créneaux le même jour) : la première la prend.
   */
  async freeSlugs(
    dates: readonly {
      readonly title: string;
      readonly number: string;
      readonly day: string | null;
    }[],
  ): Promise<readonly string[]> {
    const proposed = dates.map(({ title, number, day }) => proposedSlugs(title, number, day));
    const taken = await this.slugs.takenAmong(proposed.map(([wished]) => wished));
    const given = new Set(taken);
    return proposed.map(([wished, unique]) => {
      const slug = given.has(wished) ? unique : wished;
      given.add(slug);
      return slug;
    });
  }

  private currentYear(): number {
    return Number(instantToLocal(this.clock.now()).day.slice(0, 4));
  }

  private identityOf(legalEntityId: string, year: number, rank: number): EventIdentity {
    return { id: this.ids.next(), number: eventNumber(year, rank), legalEntityId };
  }
}
