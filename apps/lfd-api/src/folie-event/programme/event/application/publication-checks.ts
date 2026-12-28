import { Injectable } from "@nestjs/common";

import { IssuanceReadiness } from "../../../../invoicing/channels/readings/issuance-readiness.js";
import {
  isSellerRefusal,
  phraseOfSellerRefusal,
} from "../../../../invoicing/channels/requests/index.js";
import { PaymentMethodsOfEntity } from "../../../../payment/channels/requests/index.js";
import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { TermsInForce } from "../../channels/terms-in-force.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import { VenueReader } from "../../venue/domain/ports/venue.reader.js";
import type { Event } from "../domain/entities/event.js";
import type {
  CardAccountsReady,
  SaleReadiness,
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

/** De quoi vendre sur un événement en ligne : le compte qui encaisse, et les CGV. */
export async function saleReadiness(
  methods: PaymentMethodsOfEntity,
  terms: TermsInForce,
  legalEntityId: string,
): Promise<SaleReadiness> {
  return {
    cardAccounts: await cardAccountsReady(methods, legalEntityId),
    salesTermsPublished: (await terms.salesTermsOf(legalEntityId)) !== null,
  };
}

/**
 * Ce qui manque à une société pour facturer, relu chez `invoicing` : le
 * vendeur seul — identité, mentions, préfixe —, sans acheteur.
 */
async function sellerCannotInvoice(
  readiness: IssuanceReadiness,
  legalEntityId: string,
): Promise<readonly string[]> {
  try {
    const refusals = await readiness.refusalsOf({
      legalEntityId,
      buyer: null,
      paymentMeans: null,
      commitmentRequirement: null,
      budgetCommitment: null,
      references: [],
    });
    return refusals.filter(isSellerRefusal).map(phraseOfSellerRefusal);
  } catch (error: unknown) {
    // La composition du vendeur refuse sans code ce qui lui manque (le compte
    // créancier) : son message est le manque, dit dans les mots de la société.
    if (error instanceof BusinessError) {
      return [error.message];
    }
    throw error;
  }
}

/**
 * Relit, au moment de mettre en ligne, si la société et le lieu servent
 * encore, les comptes de carte prêts de chaque société — chez `payment`,
 * qui encaisse (`plan-e4.md`, § 6) — et si elle peut facturer — chez
 * `invoicing` : chaque achat payant a sa facture (`plan-e5.md`, § 12.5) —, et si elle a
 * des CGV publiées à faire accepter.
 */
@Injectable()
export class PublicationChecks {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly venues: VenueReader,
    private readonly methods: PaymentMethodsOfEntity,
    private readonly readiness: IssuanceReadiness,
    private readonly terms: TermsInForce,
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
    const invoicing = new Map<string, readonly string[]>();
    const withTerms = new Set<string>();
    for (const id of new Set(events.map(({ legalEntityId }) => legalEntityId))) {
      accounts.set(id, await cardAccountsReady(this.methods, id));
      // Une société hors service se dit déjà : la facture ne se juge pas sur elle.
      invoicing.set(id, companies.has(id) ? await sellerCannotInvoice(this.readiness, id) : []);
      if ((await this.terms.salesTermsOf(id)) !== null) {
        withTerms.add(id);
      }
    }
    const now = this.clock.now();
    return ({ legalEntityId, venueId }) => ({
      now,
      companyInService: companies.has(legalEntityId),
      venueInService: venueId !== null && venues.has(venueId),
      cardAccountsReady: accounts.get(legalEntityId) ?? [],
      sellerCannotInvoice: invoicing.get(legalEntityId) ?? [],
      salesTermsPublished: withTerms.has(legalEntityId),
    });
  }
}
