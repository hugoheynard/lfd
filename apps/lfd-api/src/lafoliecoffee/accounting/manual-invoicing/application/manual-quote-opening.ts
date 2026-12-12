import type { ManualQuotePayload } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { ManualQuote } from "../domain/entities/manual-quote.js";
import { ManualQuoteCreatedEvent } from "../domain/events/manual-quote.events.js";
import {
  ManualQuoteNumbering,
  ManualQuoteRepository,
} from "../domain/ports/manual-quote.repository.js";
import { ManualQuoteDrafting, type QuoteDraftingContext } from "./manual-quote-drafting.js";

/**
 * **Ouvre un brouillon de devis** (`plan-facture-libre.md`, § 2.6), sous
 * l'unité de travail de l'appelant : le contenu (acheteur ponctuel créé au
 * besoin), le numéro `DV-…` pris au compteur de la société, le devis rangé et
 * le fait `manual_quote.created`. Partagé par la saisie et la duplication.
 */
@Injectable()
export class ManualQuoteOpening {
  constructor(
    private readonly drafting: ManualQuoteDrafting,
    private readonly numbering: ManualQuoteNumbering,
    private readonly quotes: ManualQuoteRepository,
    private readonly events: DomainEventPublisher,
    private readonly ids: IdGenerator,
  ) {}

  /** @returns l'identifiant du brouillon. */
  async open(
    payload: ManualQuotePayload,
    context: QuoteDraftingContext,
    duplicatedFrom: { readonly id: string; readonly name: string } | null,
  ): Promise<string> {
    const { content, entityName } = await this.drafting.contentOf(payload, context);
    const number = await this.numbering.next(
      content.legalEntityId,
      entityName,
      Number(context.today.slice(0, 4)),
    );
    const quote = ManualQuote.draft({
      id: this.ids.next(),
      number: number.value,
      content,
      duplicatedFromId: duplicatedFrom?.id ?? null,
      staffId: context.staffId,
      at: context.at,
      today: context.today,
    });
    await this.quotes.create(quote);
    await this.events.publishTraced(
      new ManualQuoteCreatedEvent(quote.toState(), entityName, duplicatedFrom, context.at),
    );
    return quote.id;
  }
}
