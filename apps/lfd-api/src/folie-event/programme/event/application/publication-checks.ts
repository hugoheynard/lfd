import { Injectable } from "@nestjs/common";

import { PaymentMethodsOfEntity } from "../../../../payment/channels/requests/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { VenueReader } from "../../venue/domain/ports/venue.reader.js";
import type { Event } from "../domain/entities/event.js";
import type {
  CardAccountsReady,
  PublicationConditions,
} from "../domain/entities/publishability.js";

/**
 * Les comptes de carte prêts d'une société, relus chez `payment` : la même
 * lecture pour publier et pour écrire sur un événement en ligne.
 */
export async function cardAccountsReady(
  methods: PaymentMethodsOfEntity,
  legalEntityId: string,
): Promise<CardAccountsReady> {
  return (await methods.of(legalEntityId))?.card.accounts ?? [];
}

/**
 * Relit, au moment de mettre en ligne, si la société et le lieu servent
 * encore, et les comptes de carte prêts de chaque société — chez `payment`,
 * qui encaisse (`plan-e4.md`, § 6).
 */
@Injectable()
export class PublicationChecks {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly venues: VenueReader,
    private readonly methods: PaymentMethodsOfEntity,
    private readonly clock: Clock,
  ) {}

  /** Les lectures se font une fois pour tout le lot. */
  async for(
    events: readonly Event[],
    scope: CompanyScope,
  ): Promise<(event: Event) => PublicationConditions> {
    const companies = await this.desk.companiesInService();
    const venues = new Set<string>();
    for (const id of new Set(events.flatMap(({ venueId }) => venueId ?? []))) {
      if ((await this.venues.one(id, scope))?.status === "active") {
        venues.add(id);
      }
    }
    const accounts = new Map<string, readonly string[]>();
    for (const id of new Set(events.map(({ legalEntityId }) => legalEntityId))) {
      accounts.set(id, await cardAccountsReady(this.methods, id));
    }
    const now = this.clock.now();
    return ({ legalEntityId, venueId }) => ({
      now,
      companyInService: companies.has(legalEntityId),
      venueInService: venueId !== null && venues.has(venueId),
      cardAccountsReady: accounts.get(legalEntityId) ?? [],
    });
  }
}
