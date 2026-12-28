import type { FolieEventLegalVersionView } from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { PublishedLegalTexts } from "../../../../legal-texts/channels/readings/index.js";
import { LegalVersionNotFoundError } from "../domain/legal-errors.js";
import { LEGAL_APPLICATION, siteText, type SiteKind } from "../domain/legal-holders.js";

export class GetLegalVersionQuery {
  constructor(
    /** Une version précise, celle qu'on a acceptée par exemple, ou un texte du site en vigueur. */
    readonly wanted: { readonly versionId: string } | { readonly inForce: SiteKind },
  ) {}
}

/** Un texte publié, pour tout le monde. Un brouillon n'est jamais servi. */
@QueryHandler(GetLegalVersionQuery)
export class GetLegalVersionHandler implements IQueryHandler<
  GetLegalVersionQuery,
  FolieEventLegalVersionView
> {
  constructor(
    private readonly texts: PublishedLegalTexts,
    private readonly names: EntityNames,
  ) {}

  async execute({ wanted }: GetLegalVersionQuery): Promise<FolieEventLegalVersionView> {
    const versionId =
      "versionId" in wanted
        ? wanted.versionId
        : (await this.texts.inForce(siteText(wanted.inForce)))?.versionId;
    const found = versionId === undefined ? null : await this.texts.version(versionId);
    // Une version d'une autre application n'est pas d'ici.
    if (found === null || found.ref.application !== LEGAL_APPLICATION) {
      throw new LegalVersionNotFoundError();
    }
    const { ref, content, publishedAt, number, superseded } = found;
    const seller = ref.kind === "sales_terms" ? await this.names.namesOf([ref.holder]) : null;
    return {
      versionId: found.versionId,
      number,
      publishedAt: publishedAt.toISOString(),
      sellerName: seller?.get(ref.holder) ?? null,
      superseded,
      ...content,
    };
  }
}
