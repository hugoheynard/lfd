import { Injectable } from "@nestjs/common";

import {
  MediaCarriers,
  type Carrier,
  type ImageReplacement,
} from "../../../../media/channels/carriers/media-carriers.js";
import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { ThemeRepository } from "../../theme/domain/ports/theme.repository.js";
import { PosterCarriers } from "../domain/poster-carriers.js";
import { PosterOfAnotherCompanyError } from "../domain/poster-errors.js";

/**
 * **Ce que Folie Event répond à la médiathèque** : quels thèmes montrent une
 * image en affiche. Le compte ignore le mur entre sociétés, pour qu'aucune
 * affiche ne se supprime ; les noms et le remplacement le suivent.
 */
@Injectable()
export class PosterMediaCarriers extends MediaCarriers {
  constructor(
    private readonly carriers: PosterCarriers,
    private readonly scopes: CompanyScopes,
    private readonly themes: ThemeRepository,
  ) {
    super();
  }

  usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    return this.carriers.usesOf(urls);
  }

  async carriersOf(url: string, viewerStaffUserId: string): Promise<readonly Carrier[]> {
    const themes = await this.carriers.themesShowing(url);
    if (themes.length === 0) {
      return [];
    }
    const scope = await this.scopes.of(viewerStaffUserId);
    const visible = themes.filter((theme) => scope.includes(theme.legalEntityId));
    const hidden = themes.length - visible.length;
    return [
      ...visible.map(({ id, label }) => ({ kind: "folie_event_theme" as const, id, label })),
      ...Array.from({ length: hidden }, (_, index) => ({
        kind: "restricted" as const,
        id: `folie_event_${String(index + 1)}`,
        label: "Folie Event, société que vous ne gérez pas",
      })),
    ];
  }

  /**
   * Repointe par l'agrégat, dans la transaction de la médiathèque, qui a déjà
   * tracé le remplacement.
   *
   * @throws {PosterOfAnotherCompanyError} un thème hors périmètre montre
   *         l'image : tout le remplacement est annulé.
   */
  async repoint({ from, to, staffId }: ImageReplacement, ticket: WriteTicket): Promise<number> {
    void ticket;
    const showing = await this.carriers.themesShowing(from);
    if (showing.length === 0) {
      return 0;
    }
    const scope = await this.scopes.of(staffId);
    if (showing.some((theme) => !scope.includes(theme.legalEntityId))) {
      throw new PosterOfAnotherCompanyError();
    }
    let changed = 0;
    for (const { id } of showing) {
      const theme = await this.themes.load(id, scope);
      if (theme?.repointPoster(from, to) === true) {
        await this.themes.save(theme, scope);
        changed += 1;
      }
    }
    return changed;
  }
}
