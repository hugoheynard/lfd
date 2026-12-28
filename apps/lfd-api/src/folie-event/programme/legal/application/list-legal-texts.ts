import type { FolieEventLegalTextsView, FolieEventLegalTextView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import {
  LegalDrafts,
  type LegalDraft,
  type LegalTextRef,
} from "../../../../legal-texts/channels/readings/index.js";
import {
  StaffAuthorDirectory,
  type StaffAuthors,
} from "../../../../staff/directory/domain/staff-author-directory.js";
import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import {
  LEGAL_APPLICATION,
  salesTermsOf,
  SITE_HOLDER,
  SITE_KINDS,
  siteText,
} from "../domain/legal-holders.js";
import { LegalDesk } from "./legal-desk.js";

export class ListLegalTextsQuery {
  constructor(readonly staffUserId: string) {}
}

/** Les CGV de mes sociétés et les textes du site, ceux jamais écrits compris. */
@QueryHandler(ListLegalTextsQuery)
export class ListLegalTextsHandler implements IQueryHandler<
  ListLegalTextsQuery,
  FolieEventLegalTextsView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly desk: LegalDesk,
    private readonly drafts: LegalDrafts,
    private readonly names: EntityNames,
    private readonly authors: StaffAuthorDirectory,
  ) {}

  async execute({ staffUserId }: ListLegalTextsQuery): Promise<FolieEventLegalTextsView> {
    const scope = await this.scopes.of(staffUserId);
    const companies = scope.legalEntityIds;
    if (companies.length === 0) {
      return { texts: [], canWriteSiteTexts: false };
    }
    const held = await this.drafts.of(LEGAL_APPLICATION, [...companies, SITE_HOLDER]);
    const names = await this.names.namesOf(companies);
    const authors = await this.authors.identify(
      held.map(({ published }) => published?.publishedByStaffId ?? null),
    );
    const viewOf = (ref: LegalTextRef, company: FolieEventLegalTextView["company"]) =>
      textView(
        ref,
        company,
        held.find((one) => one.ref.holder === ref.holder && one.ref.kind === ref.kind),
        authors,
      );
    return {
      texts: [
        ...companies
          .map((id) => ({ id, name: names.get(id) ?? id }))
          .sort((a, b) => a.name.localeCompare(b.name, "fr"))
          .map((company) => viewOf(salesTermsOf(company.id), company)),
        ...SITE_KINDS.map((kind) => viewOf(siteText(kind), null)),
      ],
      canWriteSiteTexts: await this.desk.managesAll(scope),
    };
  }
}

function textView(
  { kind }: LegalTextRef,
  company: FolieEventLegalTextView["company"],
  held: LegalDraft | undefined,
  authors: StaffAuthors,
): FolieEventLegalTextView {
  const published = held?.published ?? null;
  return {
    kind,
    company,
    draft: held?.draft ?? null,
    version: held?.version ?? 0,
    published:
      published === null
        ? null
        : {
            versionId: published.versionId,
            number: published.number,
            publishedAt: published.publishedAt.toISOString(),
            publishedByName: authors.nameOf(published.publishedByStaffId),
          },
    unpublishedChanges: held?.unpublishedChanges ?? false,
  };
}
