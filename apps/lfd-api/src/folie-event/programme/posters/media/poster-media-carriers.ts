import { Injectable } from "@nestjs/common";

import {
  MediaCarriers,
  type Carrier,
  type ImageReplacement,
} from "../../../../media/channels/carriers/media-carriers.js";
import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { CompanyScope } from "../../access/domain/company-scope.js";
import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { EventRepository } from "../../event/domain/ports/event.repository.js";
import { RecurringEventRepository } from "../../recurring/domain/ports/recurring-event.repository.js";
import { ThemeRepository } from "../../theme/domain/ports/theme.repository.js";
import { PosterCarriers, type PosterCarrier } from "../domain/poster-carriers.js";
import { PosterOfAnotherCompanyError } from "../domain/poster-errors.js";

/**
 * **Ce que Folie Event répond à la médiathèque** : quels thèmes,
 * quels événements récurrents et quels événements montrent une image, en affiche ou en logo. Le compte ignore le mur entre sociétés,
 * pour qu'aucune image montrée ne se supprime ; les noms et le remplacement le suivent.
 */
@Injectable()
export class PosterMediaCarriers extends MediaCarriers {
  constructor(
    private readonly carriers: PosterCarriers,
    private readonly scopes: CompanyScopes,
    private readonly themes: ThemeRepository,
    private readonly events: EventRepository,
    private readonly recurringEvents: RecurringEventRepository,
    private readonly clock: Clock,
  ) {
    super();
  }

  usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    return this.carriers.usesOf(urls);
  }

  async carriersOf(url: string, viewerStaffUserId: string): Promise<readonly Carrier[]> {
    const showing = await this.carriers.showing(url);
    if (showing.length === 0) {
      return [];
    }
    const scope = await this.scopes.of(viewerStaffUserId);
    const visible = showing.filter((carrier) => scope.includes(carrier.legalEntityId));
    const hidden = showing.length - visible.length;
    return [
      ...visible.map(({ kind, id, label }) => ({
        kind: `folie_event_${kind}` as const,
        id,
        label,
      })),
      ...Array.from({ length: hidden }, (_, index) => ({
        kind: "restricted" as const,
        id: `folie_event_${String(index + 1)}`,
        label: "Folie Events, société que vous ne gérez pas",
      })),
    ];
  }

  /**
   * Repointe par l'agrégat, dans la transaction de la médiathèque, qui a déjà
   * tracé le remplacement.
   *
   * @throws {PosterOfAnotherCompanyError} une fiche hors périmètre montre
   *         l'image : tout le remplacement est annulé.
   */
  async repoint({ from, to, staffId }: ImageReplacement, ticket: WriteTicket): Promise<number> {
    void ticket;
    const showing = await this.carriers.showing(from);
    if (showing.length === 0) {
      return 0;
    }
    const scope = await this.scopes.of(staffId);
    if (showing.some((carrier) => !scope.includes(carrier.legalEntityId))) {
      throw new PosterOfAnotherCompanyError();
    }
    let changed = 0;
    for (const carrier of showing) {
      changed += (await this.repointOne(carrier, { from, to }, scope)) ? 1 : 0;
    }
    return changed;
  }

  private async repointOne(
    { kind, id }: PosterCarrier,
    { from, to }: { readonly from: string; readonly to: string },
    scope: CompanyScope,
  ): Promise<boolean> {
    if (kind === "theme") {
      const theme = await this.themes.load(id, scope);
      if (theme?.repointPoster(from, to) !== true) {
        return false;
      }
      await this.themes.save(theme, scope);
      return true;
    }
    if (kind === "recurring_event") {
      const recurring = await this.recurringEvents.load(id, scope);
      if (recurring?.repointPoster(from, to) !== true) {
        return false;
      }
      await this.recurringEvents.savePlan(recurring, scope, this.clock.now());
      return true;
    }
    const event = await this.events.load(id, scope);
    if (event?.repointImage(from, to) !== true) {
      return false;
    }
    await this.events.save(event, scope, this.clock.now());
    return true;
  }
}
